import json,sys,pathlib,math,os
from pathlib import Path
root=Path(__file__).resolve().parent/'site'
nodes=dict(gate=(0,0), fountain=(80,0),library=(180,0),east=(180,60),cafe=(80,60),student=(80,-80),tower=(180,-80),terrace=(380,0),island=(450,0))
def point(k):
    x,y=nodes[k]
    return dict(lat=round(10+y/111195,7),lng=round(-20+x/(111195*math.cos(math.radians(10))),7))
def seed():
    folder=root/'content/collections/facilities'
    folder.mkdir(exist_ok=True,parents=True)
    folder.with_suffix('.yaml').write_text('title: Facilities\n')
    (root/'content/taxonomies').mkdir(exist_ok=True)
    (root/'content/taxonomies/point_of_interest_categories.yaml').write_text('title: Categories\n')
    for k,title in dict(gate='Garden Gate',library='Library',cafe='Campus Cafe',student='Student Center',tower='Bell Tower',terrace='Sun Terrace').items():
        data=dict(id=k,title=title,blueprint='point_of_interest',map=point(k),published=True)
        if k=='library':
            data.update(blueprint='building',entrances=[
             dict(id='main',label='South doors',is_main=True,step_free='no',map=point(k),arrival_description='Look for the brass book sign.'),
             dict(id='east',label='East doors',is_main=False,step_free='yes',map=point('east'),arrival_description='Look for the blue awning.')])
        (folder/(k+'.md')).write_text('---\n'+''.join(key+': '+json.dumps(value)+'\n' for key,value in data.items())+'---\n')
def graph(closed):
    features=[]
    def path(a,b,name,**extra):
        features.append(dict(type='Feature',properties=dict(name=name,**extra),geometry=dict(type='LineString',coordinates=[[point(k)['lng'],point(k)['lat']] for k in [a,b]])))
    path('gate','fountain','Fountain Walk')
    path('fountain','library','Library Stairs',steps=True,closed=closed)
    path('fountain','cafe','Cafe Path')
    path('cafe','east','East Ramp')
    path('east','library','Library Loop')
    path('fountain','student','Student Walk')
    path('student','tower','Tower Stairs',steps=True)
    path('terrace','island','Terrace Path')
    file=root/'walkways.geojson'
    import time
    while file.exists() and int(file.stat().st_mtime)>=int(time.time()): time.sleep(.1)
    temp=file.with_suffix('.tmp')
    temp.write_text(json.dumps(dict(type='FeatureCollection',features=features),indent=2))
    temp.replace(file)
if __name__=='__main__':
    mode=sys.argv[1]
    if mode not in ('seed','close','open'): raise ValueError(mode)
    if mode=='seed': seed()
    graph(mode=='close')
