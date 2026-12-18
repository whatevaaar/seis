import { ART } from "../config/constants.js";
import { CHAPTER } from "./chapter01.js";
import { HOTEL,SHADOW_BOXES,COVER_SPOTS,LIGHT_SWITCHES } from "./hotel.js";
import { CHAPTER02,DEPOT,DEPOT_LIGHTS,DEPOT_SHADOWS,DEPOT_COVER,DEPOT_SWITCHES } from "./depot.js";
export const LEVELS=[
  {id:"hotel",chapter:CHAPTER,bounds:HOTEL,lights:ART.LIGHTS,shadows:SHADOW_BOXES,cover:COVER_SPOTS,
    switches:LIGHT_SWITCHES,spawn:[0,34],patrols:{el_traje:[[1.8,29],[-2.1,18],[1.8,9],[-1.9,16],[2.7,29]],hunter:[[3.4,51.6],[3.4,48.7],[-2.5,45.5],[2,34],[-2,27],[-3.4,51.6],[-3.6,56]]}},
  {id:"depot",chapter:CHAPTER02,bounds:DEPOT,lights:DEPOT_LIGHTS,shadows:DEPOT_SHADOWS,cover:DEPOT_COVER,
    switches:DEPOT_SWITCHES,spawn:[4.0,22.8],patrols:{el_traje:[[4.3,12],[0,3.9],[-4.2,11],[-4.2,16],[-4.0,25],[0,28.1],[4,23]]}},
];
export function requiredFlags(required,flags){
  return !required||(Array.isArray(required)?required:[required]).every(flag=>flags[flag]);
}
export const nextMission=index=>(index+1)%LEVELS.length;
