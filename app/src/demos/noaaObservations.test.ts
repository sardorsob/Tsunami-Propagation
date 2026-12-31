import {it,expect} from "vitest";
import {observations,tenMinuteCounts} from "./noaaObservations";
import type {SliceStation,SliceView} from "./slices";
const view={event:{event_id:"test"},window:{start_utc:"2011-03-11T00:00:00Z",end_utc_exclusive:"2011-03-11T01:00:00Z"}} as SliceView;
const station={station_id:"1617760",product:"one_minute_water_level",source:{source_id:"NOAA"}} as SliceStation;
const row=(minute:string,v:string)=>({t:"2011-03-11 00:"+minute,v,q:"p"});
const read=(data:ReturnType<typeof row>[],id="1617760")=>observations(view,station,{metadata:{id},data});
it("keeps zero and flags, breaks at blanks and missing samples",()=>{
  const record=read([row("00","0"),row("01",""),row("02","0.3"),row("04","-0.1")]);
  expect(record.segments.map(line=>line.map(p=>p.v))).toEqual([[0],[0.3],[-0.1]]);
  expect(record.rows[1]).toMatchObject({numeric_value:null,qc_json:{q:"p"}});
  expect(record.counts.blank).toBe(1);
});
it("rejects wrong gauges, malformed rows, reversals and empty windows",()=>{
  expect(()=>read([row("00","1")],"other")).toThrow();
  for(const rows of [[],[row("00","")],[row("00","nan")],[row("62","1")],[row("02","0"),row("01","1")]])
    expect(()=>read(rows)).toThrow();
});
it("counts numeric readings in half-open lens windows relative to each origin",()=>{
  const origin=Date.parse(view.window.start_utc);
  const records=read([row("00","0"),row("01",""),row("09","2"),row("10","3")]);
  expect(tenMinuteCounts(records,origin).slice(0,3)).toEqual([2,1,0]);
  expect(tenMinuteCounts(records,origin+120).slice(0,2)).toEqual([2,0]);
  expect(tenMinuteCounts(records,origin-30*3600000)).toEqual(Array(180).fill(0));
  const revised=observations(view,{...station,product:"water_level"},
    {metadata:{id:station.station_id},data:[row("00","1"),row("06","0"),row("12","-1")]});
  expect(tenMinuteCounts(revised,origin).slice(0,2)).toEqual([2,1]);
});
