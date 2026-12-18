import { test } from "node:test";
import assert from "node:assert/strict";
import { CHAPTER } from "../src/scene/chapter01.js";
import { createStory, dispatchStory, tickStory, resetStory, storyCheckpoint } from "../src/game/story.js";
const dispatch=(story,type,target)=>dispatchStory(story,{type,target});
test("entry captions are ordered, timed and fire only once",()=>{
  const story=createStory(CHAPTER);
  assert.equal(dispatch(story,"entered","hotel"),true);
  assert.equal(dispatch(story,"entered","hotel"),false);
  tickStory(story,0);
  assert.equal(story.beat,CHAPTER.beats.arrival);
  tickStory(story,2.4);
  assert.equal(story.beat,CHAPTER.beats.intro);
  tickStory(story,7);
  assert.equal(story.beat,null);
});
test("exit stays locked until encounter resolves, then chapter completes",()=>{
  const story=createStory(CHAPTER);
  assert.equal(dispatch(story,"interacted","exit"),false);
  assert.equal(dispatch(story,"actor_defeated","el_traje"),true);
  assert.equal(story.flags.duel_resolved,true);
  assert.equal(dispatch(story,"interacted","exit"),true);
  tickStory(story,0);
  assert.equal(story.beat,CHAPTER.beats.end);
  assert.equal(story.completed,true);
  assert.deepEqual(storyCheckpoint(story),{version:1,scene:CHAPTER.id,checkpoint:"entrance",completed:true,flags:["duel_resolved"]});
  assert.equal(dispatch(story,"interacted","exit"),false);
});
test("optional clue and checkpoint reset do not affect combat or carry stale flags",()=>{
  const story=createStory(CHAPTER);
  dispatch(story,"interacted","ledger");
  assert.equal(story.flags.read_ledger,true);
  resetStory(story);
  assert.equal(story.flags.read_ledger,undefined);
  assert.equal(story.completed,false);
  assert.equal(story.queue.length,0);
  assert.equal(story.objective,CHAPTER.objective);
});
test("unrecognized events and unsupported authored actions do not execute",()=>{
  const story=createStory(CHAPTER);
  assert.equal(dispatch(story,"script","hotel"),false);
  assert.throws(()=>createStory({...CHAPTER,triggers:[{id:"x",on:"entered",target:"hotel",actions:[{type:"eval"}]}]}),/Invalid story action/);
});
