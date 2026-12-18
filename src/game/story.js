// Data-only scene interpreter. It operates on narrative state, never actor,
// movement, ammo or renderer objects. Content cannot invoke arbitrary code.
const EVENTS=new Set(["entered","zone_entered","interacted","actor_defeated","light_changed"]);
const ACTIONS=new Set(["beat","flag","objective","complete"]);
export function createStory(definition){
  const ids=new Set();
  for(const trigger of definition.triggers){
    if(ids.has(trigger.id)||!EVENTS.has(trigger.on))throw new Error("Invalid story trigger: "+trigger.id);
    ids.add(trigger.id);
    for(const action of trigger.actions){
      if(!ACTIONS.has(action.type))throw new Error("Invalid story action: "+action.type);
      if(action.type==="beat"&&!definition.beats[action.id])throw new Error("Unknown beat: "+action.id);
    }
  }
  return {
    definition, flags:Object.create(null), fired:new Set(), queue:[],
    beat:null, remaining:0, objective:definition.objective, completed:false,
  };
}
export function resetStory(story){
  Object.assign(story,createStory(story.definition));
}
function apply(story,action){
  switch(action.type){
    case "beat":
      if(action.replace){story.queue.length=0;story.remaining=0;story.beat=null;}
      story.queue.push(story.definition.beats[action.id]);break;
    case "flag": story.flags[action.id]=true;break;
    case "objective": story.objective=action.text;break;
    case "complete": story.completed=true;break;
    default: throw new Error("Unknown scene action");
  }
}
export function dispatchStory(story,event){
  if(story.completed||!EVENTS.has(event.type))return false;
  let matched=false;
  for(const trigger of story.definition.triggers){
    if(trigger.on!==event.type||trigger.target!==event.target)continue;
    if(!trigger.repeat&&story.fired.has(trigger.id))continue;
    if(trigger.requires&&!trigger.requires.every(flag=>story.flags[flag]===true))continue;
    story.fired.add(trigger.id);
    for(const action of trigger.actions)apply(story,action);
    matched=true;
  }
  return matched;
}
export function tickStory(story,dt){
  if(!Number.isFinite(dt)||dt<0)return;
  story.remaining=Math.max(0,story.remaining-dt);
  if(story.remaining>0)return;
  story.beat=story.queue.shift()??null;
  story.remaining=story.beat?.duration??0;
}
export function storyCheckpoint(story){
  return {version:1,scene:story.definition.id,checkpoint:story.definition.checkpoint,
    completed:story.completed,flags:Object.keys(story.flags).filter(flag=>story.flags[flag]===true)};
}
