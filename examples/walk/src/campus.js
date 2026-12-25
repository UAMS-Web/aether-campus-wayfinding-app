// Fixed fictional server responses. No routing or location tracking on the phone.
const gate = {id:'gate', title:'Garden Gate', entrance:'Iron arch', arrival:'Look for the green arch.', lat:0, lng:0}
const library = {id:'library', title:'Library', entrance:'South doors', arrival:'Look for the brass book sign.', lat:0.001, lng:0.001}
const terrace = {id:'terrace', title:'Sun Terrace', entrance:null, arrival:null, lat:0.0005, lng:0}
export const campus = {
  name:'Linden College',
  endpoint:'https://example.invalid/!/aether-campus-wayfinding/route',
  placesEndpoint:'https://example.invalid/!/aether-campus-wayfinding/places'
}
export const places = [gate,library,terrace].map(({id,title,lat,lng}) =>
  ({id, title, kind:'building', category:null, floor:null, lat, lng}))

function fixture(from,to,step_free,distance,duration,notes,segments) {
  return {
    from, to, step_free, distance, duration, notes,
    summary:distance+' m, about '+(duration/60)+' minutes on foot',
    geometry:{type:'LineString',coordinates:[[from.lng,from.lat],[to.lng,to.lat]]},
    steps: segments.map(([meters,instruction]) => ({meters,instruction}))
  }
}

const side = {...library, entrance:'East doors', arrival:'Look for the blue awning.'}
const stairs = ['The south entrance has six steps.']
const ramp = ['Use the east ramp. The south entrance has stairs.']
const routes = [
  fixture(gate,library,false,180,180,stairs,[
    [0,'Start under the green arch facing the fountain.'],
    [80,'Walk along the lime trees to the fountain.'],
    [100,'Turn right and climb the six steps to the south doors.'],
    [0,'You’ve reached the Library. Look for the brass book sign.']
  ]),
  fixture(library,gate,false,180,180,stairs,[
    [0,'Start outside the south doors facing the steps.'],
    [100,'Go down the six steps and walk to the fountain.'],
    [80,'Turn left and follow the lime trees to the gate.'],
    [0,'You’ve reached Garden Gate at the green arch.']
  ]),
  fixture(gate,side,true,240,240,ramp,[
    [0,'Start under the green arch facing the fountain.'],
    [80,'Follow the lime trees to the fountain.'],
    [110,'Continue straight past the pond to the blue sign.'],
    [50,'Turn right and follow the ramp to the east doors.'],
    [0,'You’ve reached the Library under the blue awning.']
  ]),
  fixture(side,gate,true,240,240,ramp,[
    [0,'Start under the blue awning outside the east doors.'],
    [50,'Follow the ramp down to the blue sign.'],
    [110,'Turn left and follow the pond path to the fountain.'],
    [80,'Continue past the lime trees to the green arch.'],
    [0,'You’ve reached Garden Gate.']
  ])
]

export async function sampleRequest(url) {
  if (url.pathname.endsWith('/places')) return Response.json({version:1,status:'ok',places})
  const q = url.searchParams
  const free = q.get('step_free') === '1'
  const route = routes.find(r => r.from.id === q.get('from') && r.to.id === q.get('to') && r.step_free === free)
  if (route) return Response.json({version:1,status:'ok',route})
  const reason = free ? 'no_step_free_route' : 'no_route'
  const message = free ? 'No step-free route serves Sun Terrace. Choose another destination.' :
    'The path to Sun Terrace is closed. Try Garden Gate and Library.'
  return Response.json({version:1,status:'failed',reason,message,directory_url:null},{status:404})
}
