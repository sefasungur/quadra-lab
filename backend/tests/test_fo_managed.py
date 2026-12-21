import os
import tempfile
import uuid
from datetime import datetime, timedelta, timezone
os.environ.setdefault("QL_DATA_DIR", tempfile.mkdtemp(prefix="qlmanaged-"))
os.environ["QL_INLINE_WORKER"] = "0"
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select, func
from app import main, services
from app.db import SessionLocal, init_db
from app.models import (PlatformKey,FoManagedClub,Organization,Membership,ApiToken,IntegrationConnection,Athlete,AthleteMapping)
BASE="/v1/integrations/futbolokulu"

@pytest.fixture
def env():
    init_db()
    with SessionLocal() as db:
        services.seed_reference_data(db)
        raw="qlp_"+uuid.uuid4().hex
        key=PlatformKey(provider="futbolokulu",token_hash=services.token_hash(raw),can_manage_clubs=True)
        db.add(key);db.commit();kid=key.id
    with TestClient(main.app) as client:
        yield client,{"Authorization":"Bearer "+raw},kid,"fo-club-"+str(uuid.uuid4().int%1000000000+100)

def body(active=True):
    return {"name":"Sentetik Kulüp","active":active,"expiresAt":(datetime.now(timezone.utc)+timedelta(minutes=30)).isoformat()}

def prepare(c,h,club):
    r=c.put(BASE+"/managed-clubs/"+club,headers=h,json=body());assert r.status_code==200,r.text
    roster={"teamId":"fo-team-77","teamName":"U14","measurementConsentConfirmed":True,"consentSource":"club_registration","confirmedBy":"fo-user-10",
            "athletes":[{"id":"fo-athlete-501","firstName":"Örnek","lastName":"Sporcu","birthYear":2012}]}
    r=c.put(BASE+"/managed-clubs/"+club+"/roster",headers=h,json=roster);assert r.status_code==200,r.text
    return {**h,"X-Quadra-Club":club},roster

def test_only_explicitly_enabled_platform_key_can_provision(env):
    c,h,kid,club=env
    with SessionLocal() as db:key=db.get(PlatformKey,kid);key.can_manage_clubs=False;db.commit()
    r=c.put(BASE+"/managed-clubs/"+club,headers=h,json=body())
    assert r.status_code==403 and r.json()["error"]=="managed_clubs_not_enabled"
    assert c.put(BASE+"/managed-clubs/"+club,json=body()).status_code==401

def test_prepare_is_idempotent_and_can_start_cmj_without_granting_pro_or_login(env):
    c,h,kid,club=env; cap,roster=prepare(c,h,club)
    first=c.put(BASE+"/managed-clubs/"+club,headers=h,json=body()).json()
    second=c.put(BASE+"/managed-clubs/"+club,headers=h,json=body()).json()
    assert first["quadraClubId"]==second["quadraClubId"]
    with SessionLocal() as db:
        row=db.scalar(select(FoManagedClub).where(FoManagedClub.external_id==club));org=db.get(Organization,row.organization_id)
        assert org.plan=="free" and not org.sandbox
        assert row.consent_record["source"] == "club_registration"
        assert db.scalar(select(func.count()).select_from(Membership).where(Membership.organization_id==org.id))==0
        conn=db.get(IntegrationConnection,row.connection_id)
        assert db.scalar(select(func.count()).select_from(ApiToken).where(ApiToken.user_id==conn.authorized_by))==0
    payload={"clientSessionId":"test-"+uuid.uuid4().hex,"teamExternalId":"fo-team-77","athleteExternalIds":["fo-athlete-501"]}
    r=c.post(BASE+"/capture/sessions",headers=cap,json=payload);assert r.status_code==201,r.text
    assert c.post(BASE+"/capture/sessions",headers=cap,json=payload).json()["sessionId"]==r.json()["sessionId"]
    assert c.get(BASE+"/clubs",headers=h).json()["clubs"]

def test_other_platform_cannot_adopt_or_access_managed_club(env):
    c,h,kid,club=env;prepare(c,h,club)
    raw="qlp_"+uuid.uuid4().hex
    with SessionLocal() as db:db.add(PlatformKey(provider="futbolokulu",token_hash=services.token_hash(raw),can_manage_clubs=True));db.commit()
    other={"Authorization":"Bearer "+raw}
    assert c.put(BASE+"/managed-clubs/"+club,headers=other,json=body()).status_code==409
    assert c.get(BASE+"/protocols/cmj",headers={**other,"X-Quadra-Club":club}).status_code==403
    assert all(x["clubId"]!=club for x in c.get(BASE+"/clubs",headers=other).json()["clubs"])

def test_inactive_club_blocks_sessions_and_existing_upload_token(env):
    c,h,kid,club=env;cap,_=prepare(c,h,club)
    s=c.post(BASE+"/capture/sessions",headers=cap,json={"clientSessionId":"test-"+uuid.uuid4().hex,"teamExternalId":"fo-team-77","athleteExternalIds":["fo-athlete-501"]}).json()
    a=c.post(BASE+"/capture/sessions/"+s["sessionId"]+"/attempts",headers=cap,json={"attemptId":"att-"+uuid.uuid4().hex,"athleteExternalId":"fo-athlete-501"}).json()
    assert c.put(BASE+"/managed-clubs/"+club,headers=h,json=body(False)).status_code==200
    assert c.get(BASE+"/protocols/cmj",headers=cap).status_code==403
    assert c.get(BASE+"/capture/attempts/"+a["attemptId"],headers={"Authorization":"Bearer "+a["upload"]["token"]}).status_code==403

def test_short_eligibility_lease_expires_closed(env):
    c,h,kid,club=env;cap,_=prepare(c,h,club)
    with SessionLocal() as db:
        row=db.scalar(select(FoManagedClub).where(FoManagedClub.external_id==club));row.expires_at=datetime.now(timezone.utc)-timedelta(seconds=1);db.commit()
    assert c.get(BASE+"/protocols/cmj",headers=cap).status_code==403
    b=body();b["expiresAt"]=(datetime.now(timezone.utc)+timedelta(hours=2)).isoformat()
    assert c.put(BASE+"/managed-clubs/"+club,headers=h,json=b).status_code==422

def test_measurement_permission_is_required_and_withdrawal_not_silently_reversed(env):
    c,h,kid,club=env;cap,roster=prepare(c,h,club)
    roster["measurementConsentConfirmed"]=False
    assert c.put(BASE+"/managed-clubs/"+club+"/roster",headers=h,json=roster).status_code==422
    with SessionLocal() as db:
        row=db.scalar(select(FoManagedClub).where(FoManagedClub.external_id==club))
        aid=db.scalar(select(AthleteMapping.athlete_id).where(AthleteMapping.connection_id==row.connection_id))
        athlete=db.get(Athlete,aid);athlete.consent_withdrawn_at=datetime.now(timezone.utc);db.commit()
    roster["measurementConsentConfirmed"]=True
    assert c.put(BASE+"/managed-clubs/"+club+"/roster",headers=h,json=roster).status_code==409

def test_existing_manual_connection_is_not_taken_over(env):
    c,h,kid,club=env
    with SessionLocal() as db:
        org=Organization(name="Mevcut kulüp",plan="pro");db.add(org);db.flush()
        db.add(IntegrationConnection(organization_id=org.id,provider="futbolokulu",remote_club_id=club,token_hash=services.token_hash(uuid.uuid4().hex)));db.commit()
    assert c.put(BASE+"/managed-clubs/"+club,headers=h,json=body()).status_code==409

def test_disabled_club_without_existing_connection_does_not_create_an_org(env):
    c,h,kid,club=env
    r=c.put(BASE+"/managed-clubs/"+club,headers=h,json=body(False));assert r.status_code==200 and r.json()["created"] is False
    with SessionLocal() as db:assert db.scalar(select(FoManagedClub).where(FoManagedClub.external_id==club)) is None
