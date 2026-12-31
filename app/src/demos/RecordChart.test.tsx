import {renderToStaticMarkup} from "react-dom/server";
import {expect,it} from "vitest";
import {SliceChart} from "./RecordChart";
import {observations} from "./noaaObservations";
import type {SliceStation,SliceView} from "./slices";

it("keeps gaps and single points when the cursor divides a station trace",()=>{
  const start="2011-03-11T00:00:00Z";
  const view={event:{event_id:"test"},window:{start_utc:start,end_utc_exclusive:"2011-03-11T01:00:00Z"}} as SliceView;
  const station={station_id:"1617760",product:"one_minute_water_level",source:{source_id:"NOAA"}} as SliceStation;
  const data=["0","1","2","","0"].map((v,i)=>({t:"2011-03-11 00:0"+i,v}));
  const records=observations(view,station,{metadata:{id:station.station_id},data});
  function paths(minutes:number){
    const html=renderToStaticMarkup(<SliceChart records={records} station={station} role="selected"
      cursorMs={Date.parse(start)+minutes*60000}/>);
    return Array.from(html.matchAll(/<path d="([^"]*)"/g),match=>match[1]);
  }
  const [whole,after]=paths(5);
  expect(after).toBe("");
  expect(whole).toMatch(/^M[^ML]+L[^ML]+L[^ML]+M[^ML]+h0\.01$/);
  const [first,middle,last,single]=whole.split(/[ML]/).slice(1);
  expect(paths(0)).toEqual([`M${first}h0.01`,whole]);
  expect(paths(1)).toEqual([`M${first}L${middle}`,`M${middle}L${last}M${single}`]);
  expect(paths(3)).toEqual([`M${first}L${middle}L${last}`,`M${single}`]);
});
