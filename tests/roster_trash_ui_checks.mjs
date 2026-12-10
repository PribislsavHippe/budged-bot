// Корзина в таблице графика (правило владельца 16.11.2026): убранный сотрудник серый на своей строке,
// его клетки не правятся и не считаются в «В смене»; экранирование имён сохраняется.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const window={};
runInNewContext(readFileSync(new URL('../webapp/schedule-grid.js',import.meta.url),'utf8'),{window,Date,Math,String,Number,Object,Array,Set,Map,JSON,isNaN,parseFloat,parseInt});
const G=window.ScheduleGrid;
// Интервал можно вставить как он показан в расписании, с типографским тире.
for (const value of ['9-17','9–17','09:15 — 17:30','9−17']) {
  const shift = G.parse(value);
  assert.ok(shift, `parse shift interval: ${value}`);
  assert.equal(shift.start, value === '09:15 — 17:30' ? 9.25 : 9);
  assert.equal(shift.end, value === '09:15 — 17:30' ? 17.5 : 17);
}
assert.equal(G.parse('9––17'), null);
const days=['2026-11-16','2026-11-17'];
const html=G.table({days,edit:true,weekGap:false,people:[{name:'Аня',cells:{'2026-11-16':'9'}},{name:'Боря',cells:{}}],
  removed:[{name:'<Ира>',cells:{'2026-11-16':'10','2026-11-17':'10'},index:1}]});
const rows=[...html.matchAll(/<tr class="([^"]*)"><th class="sg-name" scope="row" ([^>]*)>([^<]*)/g)].map(m=>[m[1],m[2],m[3]]);
assert.deepEqual(rows.map(r=>r[2]),['Аня','&lt;Ира&gt;','Боря'],'removed person stays on their own row, escaped');
assert.equal(rows[1][0],'sg-gone');
assert.match(rows[1][1],/data-gone="0"/);
const gone=html.slice(html.indexOf('class="sg-gone"'),html.indexOf('</tr>',html.indexOf('class="sg-gone"')));
assert.ok(!gone.includes('data-r='),'removed cells are not editable targets');
assert.ok(!gone.includes('sg-x'),'no second removal button');
assert.ok(!gone.includes('draggable'),'removed shifts cannot be dragged');
const footer=html.slice(html.indexOf('<tfoot>'));
assert.deepEqual([...footer.matchAll(/<b>(\d+)<\/b>/g)].map(m=>+m[1]),[1,0],'removed shifts are not counted');
// Решения владельца 16.11.2026: желательные выходные видны, у каждого счётчик смен.
const marked=G.table({days,edit:true,counts:true,weekGap:false,people:[
  {name:'Аня',cells:{'2026-11-16':'9'},wish:['2026-11-16','2026-11-17']},
  {name:'Боря',cells:{},off:['2026-11-16'],wish:['2026-11-16']}]});
assert.match(marked,/class="sg-s  wished" title="Желательный выходной"><b>9<\/b>/,'a shift on a wished day is outlined');
assert.match(marked,/<span class="sg-s wish" title="Желательный выходной">жел<\/span>/,'an empty wished day is marked');
assert.ok(!/sg-s off">вых<\/span>[^<]*<span class="sg-s wish/.test(marked),'mandatory day off wins over a wish');
assert.deepEqual([...marked.matchAll(/<small class="sg-cnt"[^>]*>([^<]+)<\/small>/g)].map(m=>m[1]),['смен','1','0'],'shift counts per person');
assert.ok(!G.table({days,people:[{name:'Аня',cells:{}}]}).includes('sg-cnt'),'team view has no counter');
const staffing=G.table({days,people:[{name:'Аня',cells:{[days[0]]:'9',[days[1]]:'9'}}],
  need:day=>day===days[0]?1:2,approvedCount:day=>day===days[0]?1:2});
assert.match(staffing,/class="sg-approved" title="Утверждено: 1"><b>1<\/b>/);
assert.match(staffing,/class="sg-bad" title="Утверждено: 2"><b>1<\/b>/);
assert.equal(G.staffingNeed(days[0],{count:5,approved_count:0},{}),0);
assert.equal(G.wishOrder([]),'');
const queue=G.wishOrder([{name:'<Боря>',kind:'preferred',ranked:true},{name:'Аня',kind:'required',ranked:true},
  {name:'Вика',kind:'required',ranked:false}]);
assert.match(queue,/<ol><li>&lt;Боря&gt; · желательно<\/li><li>Аня · обязательно<\/li><\/ol>/);
assert.match(queue,/Время подачи не записано<\/p><ul><li>Вика · обязательно<\/li><\/ul>/);
const wishDay='2026-11-16';
const staleWishDraft={people:[{name:'Аня'}],wish_off:{'Аня':[wishDay]},wish_dates:{'Аня':[wishDay]},off_requested:{'Аня':[wishDay]}};
const clearedWishes={desired:{},weekdays:{},requests:{},request_order:{}};
assert.equal(G.preferredDays('Аня',[wishDay],staleWishDraft,null)[0],wishDay,'offline view uses the saved snapshot');
assert.equal(G.preferredDays('Аня',[wishDay],staleWishDraft,clearedWishes).length,0,'a live removal takes precedence over the snapshot');
assert.equal(G.editableWishOrder(wishDay,staleWishDraft,clearedWishes),'','removed requests no longer appear in the editor');

const wishDraft={people:[{name:'Аня'},{name:'Боря'},{name:'Вика'}],wish_ignored:{'Боря':[wishDay]}};
const wishes={request_order:{[wishDay]:[{name:'Аня',kind:'required',ranked:true},{name:'Боря',kind:'preferred',ranked:true}]},
  desired:{'Боря':[wishDay]},weekdays:{'Вика':[0]}};
assert.equal(G.preferredDays('Боря',[wishDay],wishDraft,wishes).length,0);
assert.equal(G.preferredDays('Вика',[wishDay],wishDraft,wishes)[0],wishDay);
const editable=G.editableWishOrder(wishDay,wishDraft,wishes);
assert.ok(!editable.includes('data-wish-ignore="Аня"'),'mandatory requests have no action');
assert.match(editable,/data-wish-ignore="Боря" aria-label="Вернуть желательный выходной: Боря"/);
assert.match(editable,/data-wish-ignore="Вика" aria-label="Убрать желательный выходной: Вика"/);
const restored=G.toggleWishIgnored(wishDraft.wish_ignored,'Боря',wishDay);
assert.equal(JSON.stringify(restored),'{}');
assert.equal(wishDraft.wish_ignored['Боря'][0],wishDay,'the input snapshot is not mutated');
assert.match(G.editableWishOrder(wishDay,{...wishDraft,wish_ignored:restored},wishes),
  /data-wish-ignore="Боря" aria-label="Убрать желательный выходной: Боря"/);
console.log('Roster grid UI checks passed: greyed row in place, not editable, not counted, escaped; wished days marked; shift counts.');
