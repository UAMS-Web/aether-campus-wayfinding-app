// Fixed fictional server responses. No routing or location tracking on the phone.
import {at} from './linden.js'

const point = (east, north) => { const [lng, lat] = at(east, north); return {lat, lng} }
const nodes = {gate:[0,0], fountain:[80,0], library:[180,0], cafe:[80,60], east:[180,60], terrace:[380,0]}
const gate = {id:'gate', title:'Garden Gate', entrance:'Iron arch', arrival:'Look for the green arch.', ...point(0,0)}
const library = {id:'library', title:'Library', entrance:'South doors', arrival:'Look for the brass book sign.', ...point(180,0)}
const terrace = {id:'terrace', title:'Sun Terrace', entrance:null, arrival:null, ...point(380,0)}
// As the server's place list sends them.
const place = ({id,title,lat,lng},slug,name,floor) => ({id,title,kind:'point_of_interest',category:{slug,title:name},floor,lat,lng})
export const campus = {
  name:'Linden College',
  places:[
    place(gate,'outdoors','Outdoors',null),
    place(library,'study','Study spaces','Level 1'),
    place(terrace,'outdoors','Outdoors',null)
  ],
  // As the server's list of codes sends them. A printed code holds https://example.invalid/campus/at/gate2345
  anchors:[{code:'gate2345',place:'gate'},{code:'read2345',place:'library'}],
  endpoint:'https://example.invalid/!/aether-campus-wayfinding/route'
}

// Each step gives its distance, words and the index in `path` where it begins.
function fixture(from,to,step_free,distance,duration,notes,path,segments) {
  return {
    from, to, step_free, distance, duration, notes,
    summary:distance+' m, about '+(duration/60)+' minutes on foot',
    geometry:{type:'LineString',coordinates:path.map(name => at(...nodes[name]))},
    steps: segments.map(([meters,instruction,coordinate]) => ({meters,instruction,coordinate}))
  }
}

const side = {...library, ...point(180,60), entrance:'East doors', arrival:'Look for the blue awning.'}
const stairs = ['The south entrance has six steps.']
const ramp = ['Use the east ramp. The south entrance has stairs.']
const routes = [
  fixture(gate,library,false,180,180,stairs,['gate','fountain','library'],[
    [0,'Start under the green arch facing the fountain.',0],
    [80,'Walk along the lime trees to the fountain.',0],
    [100,'Continue straight and climb the six steps to the south doors.',1],
    [0,'You’ve reached the Library. Look for the brass book sign.',2]
  ]),
  fixture(library,gate,false,180,180,stairs,['library','fountain','gate'],[
    [0,'Start outside the south doors facing the steps.',0],
    [100,'Go down the six steps and walk to the fountain.',0],
    [80,'Continue straight and follow the lime trees to the gate.',1],
    [0,'You’ve reached Garden Gate at the green arch.',2]
  ]),
  fixture(gate,side,true,240,240,ramp,['gate','fountain','cafe','east'],[
    [0,'Start under the green arch facing the fountain.',0],
    [80,'Follow the lime trees to the fountain.',0],
    [60,'Turn left and follow the cafe path.',1],
    [100,'Turn right and follow the ramp to the east doors.',2],
    [0,'You’ve reached the Library under the blue awning.',3]
  ]),
  fixture(side,gate,true,240,240,ramp,['east','cafe','fountain','gate'],[
    [0,'Start under the blue awning outside the east doors.',0],
    [100,'Follow the ramp down to the cafe.',0],
    [60,'Turn left and follow the cafe path to the fountain.',1],
    [80,'Turn right and pass the lime trees to the green arch.',2],
    [0,'You’ve reached Garden Gate.',3]
  ])
]

export async function sampleRequest(url) {
  const q = url.searchParams
  const free = q.get('step_free') === '1'
  const route = routes.find(r => r.from.id === q.get('from') && r.to.id === q.get('to') && r.step_free === free)
  if (route) return Response.json({status:'ok',route})
  const reason = free ? 'no_step_free_route' : 'no_route'
  const message = free ? 'No step-free route serves Sun Terrace. Choose another destination.' :
    'The path to Sun Terrace is closed. Try Garden Gate and Library.'
  return Response.json({status:'failed',reason,message,directory_url:null},{status:404})
}
