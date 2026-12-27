import {strict as assert} from 'node:assert'
import {Matrix4} from 'three'
import {shape,compare} from './compareGeometry.js'
const create=(guid,x=0,y=1,indices=[0,1,2])=>({guid,...shape([{
 positions:[0,0,0,1,0,0,0,y,0],indices,transform:new Matrix4().makeTranslation(x,0,0)
}],new Matrix4())})
const rows=compare([create('a'),create('b'),create('c'),create('d')],[create('a',0,1,[1,2,0]),create('b',.8),create('c',0,1.2),create('e')])
assert.deepEqual(rows.map(r=>r.kind),['Unchanged','Moved','Modified','Added','Removed'])
assert.equal(Math.round(rows[1].delta.length()*1000),800)
assert.equal(compare([create('a')],[create('a',.0001)])[0].kind,'Unchanged')
assert.ok(compare([create('a'),create('a')],[create('a')]).every(r=>r.kind==='Unmatched'))
assert.ok(compare([create(null)],[create(null)]).every(r=>r.kind==='Unmatched'))
assert.deepEqual(compare([],[]),[])
console.log('PASS Compare 3D classifications, triangle order, displacement, noise, duplicate/missing IDs and empty inputs')
