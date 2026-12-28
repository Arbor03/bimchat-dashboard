import test from 'node:test'
import assert from 'node:assert/strict'
import {problem,evaluatePlan} from './src/components/planEngine.js'
const a={key:'a',title:'Review',kind:'Activity',task:'T1',start:'2026-12-27',end:'2026-12-28',percent:0}
const b={key:'b',title:'Issue',kind:'Deliverable',document:'D1',start:'2026-12-29',end:'2026-12-29',after:'a',percent:0}
const c={key:'c',title:'Delivery',kind:'Milestone',start:'2026-12-30',end:'2026-12-30',after:'b',percent:0}
const plan=[c,b,a]
const read=(status,doc='Issued')=>evaluatePlan(plan,[{id:'T1',status}],[{id:'D1',status:doc}],'2026-12-27')
test('Calendar progress and dates are inclusive',()=>{
 assert.deepEqual(read('Open').map(x=>x.planned),[0,0,50])
 assert(problem(plan,{...a,start:'2026-02-30'}))
 assert(problem(plan,{...b,after:'c'}))
 assert(problem(plan,{...a,end:b.start}))
 assert(!problem(plan,b))
})
test('Status changes update linked progress and predecessor warnings',()=>{
 assert(read('Open')[1].blocked)
 assert(!read('Closed')[1].blocked)
 assert(read('Closed','In progress')[0].blocked)
 assert.deepEqual(read('Closed').map(x=>x.actual),[0,100,100])
 assert.equal(evaluatePlan([{...b,task:'T1'}],[{id:'T1',status:'Open'}],[{id:'D1',status:'Issued'}],'2026-12-30')[0].actual,50)
})
test('Missing links never report completion or expose progress to readers',()=>{
 assert.equal(evaluatePlan([a],[],[],'2026-12-30')[0].state,'Check link')
 assert.equal(evaluatePlan([a],[{id:'T1',status:'Closed'}],[],'2026-12-30',false)[0].actual,null)
})
