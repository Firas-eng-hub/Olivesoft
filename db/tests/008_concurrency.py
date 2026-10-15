"""Disposable-container regression tests. Never accepts a remote database URL."""
import concurrent.futures
import json
import subprocess
import sys

container = sys.argv[1]
if not container.startswith('olivesoft-phase1-'):
    raise SystemExit('Expected a task-owned disposable container')

def sql(statement):
    return subprocess.check_output(['docker','exec','-i',container,'psql','-U','postgres','-At','-v','ON_ERROR_STOP=1'], input=statement, text=True).strip()

def literal(value):
    return "'" + json.dumps(value).replace("'", "''") + "'::jsonb"

actor = '11111111-1111-4111-8111-111111111111'
request = dict(schemaVersion=1,title='Concurrent synthetic request',clientName='Example buyer',bidderName='Example bidder',language='en',desiredSlideCount=10,templateVersion='unapproved-v1',instructions='',rfpArtifactId=None)
def api(operation, payload):
    return json.loads(sql(f"SELECT public.proposal_foundation_api('{actor}','{operation}',{literal(payload)});"))

with concurrent.futures.ThreadPoolExecutor(max_workers=8) as pool:
    results = list(pool.map(lambda _: api('create',dict(idempotencyKey='concurrent-create',request=request)),range(8)))
assert sorted(r['http_status'] for r in results)==[200]*7+[201]
ids = {r['body']['id'] for r in results}
assert len(ids)==1
pid = ids.pop()
with concurrent.futures.ThreadPoolExecutor(max_workers=8) as pool:
    results = list(pool.map(lambda _: api('queue',dict(proposalId=pid,idempotencyKey='concurrent-queue')),range(8)))
assert sorted(r['http_status'] for r in results)==[200]*7+[202]
assert len({r['body']['jobs'][0]['jobId'] for r in results})==1
jid = results[0]['body']['jobs'][0]['jobId']
with concurrent.futures.ThreadPoolExecutor(max_workers=8) as pool:
    results = list(pool.map(lambda _: sql(f"SELECT public.claim_proposal_foundation_job('{jid}');"),range(8)))
claims = [json.loads(r) for r in results if r]
assert len(claims)==1
# Exhausted expired worker is made visibly failed; no fourth attempt or forced reset.
for attempt in range(3):
    if attempt:
        claim = json.loads(sql(f"SELECT public.claim_proposal_foundation_job('{jid}');"))
        assert claim['job_id']==jid
    sql(f"UPDATE proposal_private.jobs SET lease_until=clock_timestamp()-interval '1 second' WHERE id='{jid}';")
assert sql(f"SELECT public.claim_proposal_foundation_job('{jid}');")==''
r=api('retry',dict(proposalId=pid,idempotencyKey='exhausted-retry'))
assert r['http_status']==409 and r['body']['code']=='RETRY_LIMIT'
r=api('get',dict(proposalId=pid))
assert r['body']['status']=='failed' and r['body']['jobs'][0]['attempts']==3
assert r['body']['jobs'][0]['error']['code']=='RETRY_LIMIT'
assert r['body']['artifacts']==[]
print('Concurrent create/queue/claim (8 clients each), expired recovery and retry-cap assertions passed')
