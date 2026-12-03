import json
from js import Response

async def on_scheduled(event, env, ctx):
    # Query scouting_matches from D1 and compute OPR/DPR/CCWM regressions
    rows = await env.DB.prepare('SELECT team_num, data_json FROM scouting_matches').all()
    # Regression logic with numpy/pandas goes here
    return Response.new(json.dumps({'processed': len(rows.results)}))
