import {test} from 'node:test';
import assert from 'node:assert/strict';
import {setData} from '../public/js/analysis.js';
import {
  dashboardBins, personalDashboardModel, classDashboardModel,
  dashboardGauge, dashboardTrend, dashboardRadar, renderDashboard, bindDashboard,
} from '../public/js/report-dashboard.js';

const makeExam=(id,subjects,{name=`考试${id}`,short=`场${id}`,classIds=[1],totalFull=Object.values(subjects).reduce((n,s)=>n+s.full,0)}={})=>({
  id,name,short,order_index:id,class_ids:classIds,subjects,total_full:totalFull,
});
const exam1=makeExam(1,{math:{name:'数学',full:100},eng:{name:'英语',full:100}});
const exam2=makeExam(2,{math:{name:'数学',full:200},eng:{name:'英语',full:100}});
function record(subjects,total,ranks={}) {
  return {subs:Object.fromEntries(Object.entries(subjects).map(([key,s])=>[key,{s,cr:1,gr:1}])),total:{s:total,cr:ranks.cr===undefined?1:ranks.cr,gr:ranks.gr===undefined?1:ranks.gr}};
}
const learner=(id,name,exams,class_id=1)=>({id,name,class_id,exams});
function sampleData() {
  const zero=learner(1,'零分有效',{1:record({math:0,eng:0},0,{cr:null,gr:null}),2:record({math:100,eng:50},150,{cr:null,gr:null})});
  const partial=learner(2,'部分录入',{1:record({math:80,eng:null},80),2:record({math:200,eng:100},300)});
  const entrant=learner(3,'仅末场',{2:record({math:0,eng:0},0)});
  const otherClass=learner(4,'他班',{1:record({math:100,eng:100},200),2:record({math:200,eng:100},300)},2);
  const students=[zero,partial,entrant,otherClass];
  setData({exams:[exam1,exam2],students});
  return {zero,partial,entrant,otherClass,students};
}

test('dashboard bins put threshold values on the right and omit missing or invalid data',()=>{
  assert.deepEqual(dashboardBins([null,undefined,NaN,Infinity,-1,0,59.99,60,69.99,70,79.99,80,89.99,90,100,101]),[2,2,2,2,2]);
  assert.deepEqual(dashboardBins([]),[0,0,0,0,0]);
});

test('personal models count zero as real and exclude partial totals from averages and distributions',()=>{
  const {zero,partial}=sampleData();
  const model=personalDashboardModel(zero,exam2,[exam1,exam2],false);
  assert.equal(model.rate,25);
  assert.equal(model.kpis.find(k=>k.name==='完整总分记录').value,'2');
  assert.deepEqual(model.series.find(s=>s.key==='total').points.map(p=>p.own),[0,50]);
  assert.deepEqual(model.bins,[4,0,0,0,0]);
  const partialModel=personalDashboardModel(partial,exam2,[exam1,exam2],false);
  assert.equal(partialModel.rate,100);
  assert.equal(partialModel.kpis.find(k=>k.name==='完整总分记录').value,'1');
  assert.equal(partialModel.kpis.find(k=>k.name==='完整总分记录').unit,'/ 2 场');
  assert.equal(partialModel.series.find(s=>s.key==='total').points[0].own,null);
});

test('class distribution counts one interval average per eligible person, not exam-subject records',()=>{
  const {students}=sampleData();
  const model=classDashboardModel({students},[exam1,exam2]);
  assert.equal(model.rate,25); // The two exam-level class means are 0% and 50%.
  assert.deepEqual(model.bins,[2,0,0,0,1]);
  assert.equal(model.bins.reduce((a,b)=>a+b,0),3);
  assert.match(model.distributionNote,/每人先取区间均值再分档/);
});

test('single-exam statistics retain the full supplied history for trends',()=>{
  const {zero,students}=sampleData();
  const single=personalDashboardModel(zero,exam2,[exam1,exam2],true);
  assert.equal(single.series.find(s=>s.key==='total').points.length,2);
  assert.deepEqual(single.series.find(s=>s.key==='total').points.map(p=>p.label),['场1','场2']);
  assert.equal(single.rate,50);
  const range=classDashboardModel({students},[exam1,exam2]);
  assert.equal(range.kpis[0].name,'逐场班均得分率的平均');
  assert.equal(range.kpis[0].value,'25');
  assert.equal(range.kpis[1].name,'最近一场完整总分');
  assert.equal(range.kpis[1].value,'3');
  assert.equal(range.kpis[1].unit,'/ 3 人');
  assert.match(range.kpis[1].note,/完整总分覆盖/);
  assert.equal(classDashboardModel({students},[exam2]).series.find(s=>s.key==='total').points.length,1);
});

test('different full marks are compared as rates, not raw scores',()=>{
  const old=makeExam(11,{math:{name:'数学',full:100}},{classIds:[1],totalFull:100});
  const current=makeExam(12,{math:{name:'数学',full:200}},{classIds:[1],totalFull:200});
  const pupil=learner(9,'同率学生',{11:record({math:50},50),12:record({math:100},100)});
  setData({exams:[old,current],students:[pupil]});
  const model=personalDashboardModel(pupil,current,[old,current],false);
  assert.equal(model.rate,50);
  assert.equal(model.subjects[0].own,50);
  assert.deepEqual(model.series.find(s=>s.key==='math').points.map(p=>p.own),[50,50]);
});

test('ranking cards use only positive integer ranks already recorded',()=>{
  const exam=makeExam(21,{math:{name:'数学',full:100}},{classIds:[1],totalFull:100});
  const pupil=learner(1,'无名次',{21:record({math:0},0,{cr:null,gr:null})});
  setData({exams:[exam],students:[pupil]});
  const model=personalDashboardModel(pupil,exam,[exam],true);
  assert.equal(model.kpis.find(k=>k.name==='记录年级名次').value,'—');
  assert.equal(model.kpis.find(k=>k.name==='记录班级名次').value,'—');
  assert.match(model.note,/不推算人数或排名/);
  const ranked=learner(2,'已有记录',{21:record({math:0},0,{cr:3,gr:7})});
  const rankedModel=personalDashboardModel(ranked,exam,[exam],true);
  assert.equal(rankedModel.kpis.find(k=>k.name==='记录年级名次').value,'7');
  assert.equal(rankedModel.kpis.find(k=>k.name==='记录班级名次').value,'3');
});

test('trend keeps gaps and single-point snapshots without extending the axis',()=>{
  const broken=dashboardTrend({key:'math',name:'数学',points:[
    {label:'首场',name:'首场',own:20,reference:null},
    {label:'缺考',name:'缺考',own:null,reference:null},
    {label:'末场',name:'末场',own:80,reference:null},
  ]});
  assert.match(broken,/首场/); assert.match(broken,/缺考/); assert.match(broken,/末场/);
  assert.doesNotMatch(broken,/<path d="M[^"]+ L[^"]+"/);
  const one=dashboardTrend({key:'math',name:'<学科>',points:[{label:'单场',name:'单场',own:64,reference:null}]});
  assert.match(one,/不足两场有效成绩/);
  assert.match(one,/64/);
  assert.match(one,/viewBox="0 0 650 226"/);
  assert.doesNotMatch(one,/NaN|undefined/);
  assert.match(dashboardGauge(0),/0/);
  assert.doesNotMatch(dashboardGauge(null),/NaN|undefined/);
});

test('radar and dashboard escape hostile exam and subject names in HTML and JSON attributes',()=>{
  const hostile='</option><img src=x onerror=alert(1)>&"\'';
  const exam=makeExam(31,{math:{name:hostile,full:100},eng:{name:'英语',full:100},sci:{name:'科学',full:100}},
    {name:'<svg onload=alert(2)>',short:'短名"&',classIds:[1]});
  const pupil=learner(1,'学生',{31:record({math:0,eng:50,sci:100},150)});
  setData({exams:[exam],students:[pupil]});
  const model=personalDashboardModel(pupil,exam,[exam],true);
  const html=renderDashboard(model);
  assert.match(html,/&lt;\/option&gt;&lt;img/);
  assert.match(html,/&lt;svg onload=alert\(2\)&gt;/);
  assert.match(html,/data-dashboard-series="[^"]*&quot;[^"]*"/);
  assert.doesNotMatch(html,/<img|<svg onload|NaN|undefined/);
  const radar=dashboardRadar(model.subjects);
  assert.match(radar,/&lt;img src=x onerror=alert\(1\)&gt;/);
  assert.doesNotMatch(radar,/<img/);
});

test('empty and populated dashboard statistics and markup contain no NaN or undefined',()=>{
  const emptyExam=makeExam(41,{}, {classIds:[1],totalFull:0});
  const noData=learner(1,'空',{});
  setData({exams:[emptyExam],students:[noData]});
  const person=personalDashboardModel(noData,emptyExam,[emptyExam],true);
  const klass=classDashboardModel({students:[noData]},[emptyExam]);
  for(const model of [person,klass]) {
    assert.equal(model.rate,null);
    assert.equal(model.bins.reduce((a,b)=>a+b,0),0);
    assert.doesNotMatch(JSON.stringify(model),/NaN|undefined/);
    assert.doesNotMatch(renderDashboard(model),/NaN|undefined/);
  }
  assert.match(renderDashboard(person),/暂无完整有效样本/);
  assert.match(renderDashboard(klass),/暂无完整有效样本/);
  assert.match(dashboardRadar([]),/有效学科不足/);
  assert.match(dashboardTrend({name:'空',points:[{own:null}]}),/暂无有效成绩/);
});

test('renderDashboard keeps the existing cards, controls, and summary facts',()=>{
  const {zero}=sampleData();
  const html=renderDashboard(personalDashboardModel(zero,exam2,[exam1,exam2],true));
  for(const marker of ['data-report-dashboard','data-dashboard-trend','data-dashboard-inspector','rd-kpi','rd-gauge','rd-trend','rd-radar','rd-subjects','rd-distribution','rd-insight','本次总分','总分得分率']) assert.ok(html.includes(marker),marker);
});

test('bindDashboard binds once, changes series, resets inspector, and reveals clicked or keyed points',()=>{
  const {zero}=sampleData();
  const html=renderDashboard(personalDashboardModel(zero,exam2,[exam1,exam2],true));
  const json=html.match(/data-dashboard-series="([^"]+)"/)[1]
    .replaceAll('&quot;','"').replaceAll('&amp;','&').replaceAll('&lt;','<').replaceAll('&gt;','>').replaceAll('&#39;',"'");
  const listeners={};
  const selector={value:'0',addEventListener(type,fn){listeners[`selector:${type}`]=fn;}};
  const body={innerHTML:'initial'};
  const inspector={hidden:false,textContent:'old'};
  const live={textContent:''};
  const rootListeners={};
  const root={dataset:{dashboardSeries:json},querySelector(name){return ({'[data-dashboard-trend]':selector,'[data-dashboard-trend-body]':body,'[data-dashboard-inspector]':inspector,'.rd-live':live})[name];},addEventListener(type,fn){rootListeners[type]=fn;},contains(){return true;}};
  bindDashboard(root); bindDashboard(root);
  assert.equal(Object.keys(rootListeners).length,2);
  assert.equal(Object.keys(listeners).length,1);
  selector.value='1'; listeners['selector:change']();
  assert.match(body.innerHTML,/数学得分率走势/);
  assert.equal(inspector.hidden,true); assert.equal(inspector.textContent,'');
  assert.match(live.textContent,/数学/);
  const point={closest:()=>point,getAttribute:()=> '考试点选 · 数学：42%'};
  rootListeners.click({type:'click',target:point});
  assert.equal(inspector.hidden,false); assert.equal(inspector.textContent,'考试点选 · 数学：42%');
  inspector.hidden=true;
  let prevented=false;
  rootListeners.keydown({type:'keydown',target:point,key:'Enter',preventDefault(){prevented=true;}});
  assert.equal(prevented,true); assert.equal(inspector.hidden,false);
  inspector.hidden=true;
  rootListeners.keydown({type:'keydown',target:point,key:'Escape',preventDefault(){throw new Error('unexpected preventDefault');}});
  assert.equal(inspector.hidden,true);
});


test('personal historical series stay fixed across single, partial range and all exams',()=>{
  const a=makeExam(51,{math:{name:'数学',full:100},old:{name:'历史科目',full:100}});
  const gap=makeExam(52,a.subjects);
  const b=makeExam(53,{math:{name:'数学',full:200}});
  const history=[a,gap,b];
  const pupil=learner(1,'同一学生',{51:record({math:0,old:80},80),53:record({math:180},180)});
  setData({exams:history,students:[pupil]});
  const snapshots=[
    personalDashboardModel(pupil,a,[a],true,history),
    personalDashboardModel(pupil,b,[b],true,history),
    personalDashboardModel(pupil,b,[gap,b],false,history),
    personalDashboardModel(pupil,b,history,false,history),
  ];
  for(const model of snapshots) assert.deepEqual(model.series,snapshots[0].series);
  assert.deepEqual(snapshots.map(m=>m.rate),[40,90,90,65]);
  assert.deepEqual(snapshots[1].subjects.map(s=>s.key),['math']);
  assert.deepEqual(snapshots[1].series.find(s=>s.key==='old').points.map(p=>p.own),[80,null,null]);
  assert.doesNotMatch(dashboardTrend(snapshots[1].series.find(s=>s.key==='math')),/<path d="M[^"]+ L[^"]+"/);
  const empty=personalDashboardModel(pupil,b,[b],true,[]);
  assert.deepEqual(empty.series.find(s=>s.key==='total').points,[]);
  assert.equal(empty.rate,90);
});
