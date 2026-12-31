import { getCar, ROSTER } from '../../car/cars';
import { PAINTS } from '../../car/customization';
import { buildMultiplayerSetup } from '../../game/raceSetup';
import { PLAYER_ACCENTS } from '../../input/splitBindings';
import { loadoutFor } from '../../meta/garage';
import { difficulties, type DifficultySetting } from '../../meta/settings';
import { LOOK_PRESET_IDS, type LookPresetId } from '../../render/lookPresets';
import type { SplitLayout } from '../../render/viewports';
import { getTrackDef, TRACKS } from '../../tracks/registry';
import { MARQUES } from '../circuit';
import { atlas } from '../atlas';
import { battleCar, versusInk } from '../battlePrint';
import { INPUT, type GamepadLayout } from '../../input/inputConfig';
import { formatKeyCode } from '../../input/Keyboard';
import type { Action } from '../../input/menu';
import { PAD_LABELS, renderSplitKeyboardSchematic } from '../controlsSchematics';
import type { Context, Screen } from '../stack';
import { button, el, option, screen } from '../widgets';
import {
  applyFairPlayLoadout,
  carSpecSummary,
  connectedGamepadIndices,
  LOOK_LABELS,
  paintHex,
} from './mpWidgets';

export interface SplitSetupDraft {
  trackId?: string;
  pads: number[];
  playerCount: number;
  aiCount: number;
  laps?: number;
  difficulty?: DifficultySetting;
  look: LookPresetId;
  splitLayout: SplitLayout;
  mpCatchup: boolean;
  stockFairPlay: boolean;
  playerChoices: { carId: string; paintId: string }[];
}

function defaultDraft(): SplitSetupDraft {
  const roster = ROSTER.map((id) => getCar(id));
  return {
    pads: [],
    playerCount: 2,
    aiCount: 4,
    look: 'night',
    splitLayout: 'horizontal',
    mpCatchup: false,
    stockFairPlay: true,
    playerChoices: [0, 1, 2, 3].map((idx) => ({
      carId: roster[idx % roster.length].id,
      paintId: PAINTS[(idx * 2) % PAINTS.length].id,
    })),
  };
}

let savedDraft: SplitSetupDraft = defaultDraft();

export function getSplitSetupDraft(): SplitSetupDraft {
  return savedDraft;
}

export function resetSplitSetupDraft(): void {
  savedDraft = defaultDraft();
}

/** Splits a car display name into main prefix + optional trailing model badge without dropping middle words. */
export function splitCarNameBadge(name: string): { prefix: string; badge: string | null } {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length <= 1) return { prefix: words[0] ?? '', badge: null };
  return { prefix: words.slice(0, -1).join(' '), badge: words[words.length - 1] };
}

const seatKeys = [
  ['KeyA','KeyD','KeyW','KeyS','Space'],
  ['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Enter'],
  ['KeyJ','KeyL','KeyI','KeyK','KeyO'],
  ['Numpad4','Numpad6','Numpad8','Numpad5','NumpadEnter'],
];
const keyLabels = ['A D  /  W S  /  Space','← →  /  ↑ ↓  /  Enter','J L  /  I K  /  O','Num 4 6  /  8 5  /  Enter'];
const commands = ['left','right','up','down','confirm'] as const;

export function seatKey(code:string, count:number) {
  for (let i=0;i<count;i++) {
    const k = seatKeys[i].indexOf(code);
    if (k>=0) return {seat:i, action:commands[k]};
  }
}

// Assigning a pad already in use swaps seats. Keyboard zones always stay active.
export function assignPad(seats:number[], seat:number, pad:number) {
  const other=seats.indexOf(pad);
  if (pad>=0 && other>=0) seats[other]=seats[seat];
  seats[seat]=pad;
}

function playerLoadout(d:SplitSetupDraft, i:number, ctx:Context) {
  const {carId,paintId}=d.playerChoices[i];
  const slots={...loadoutFor(ctx.garage,carId).slots,paint:paintId};
  return applyFairPlayLoadout({carId,slots},d.stockFairPlay);
}

export interface SeatKeyChip {
  keys: string;
  label: string;
}

const FIXED_SEAT_CHIPS: readonly SeatKeyChip[][] = [
  [],
  [
    { keys: '↑ ↓ ← →', label: 'Drive' },
    { keys: 'R-Shift / Ctrl', label: 'Drift' },
    { keys: 'Enter / Num0', label: 'Nitro' },
    { keys: 'Bksp', label: 'Reset' },
  ],
  [
    { keys: 'I J K L', label: 'Drive' },
    { keys: 'U', label: 'Drift' },
    { keys: 'O', label: 'Nitro' },
    { keys: 'P', label: 'Reset' },
  ],
  [
    { keys: 'Num 8/4/5/6', label: 'Drive' },
    { keys: 'Num+', label: 'Drift' },
    { keys: 'NumEnter', label: 'Nitro' },
    { keys: 'Num/', label: 'Reset' },
  ],
];

export function seatControlChips(seat: number, padIndex: number, layout: GamepadLayout): readonly SeatKeyChip[] {
  if (padIndex >= 0) {
    const pad = PAD_LABELS[layout];
    return [
      { keys: 'L-Stick', label: 'Steer' },
      { keys: `${pad.throttle} / ${pad.brake}`, label: 'Gas / Brake' },
      { keys: pad.handbrake, label: 'Drift' },
      { keys: pad.nitro, label: 'Nitro' },
      { keys: pad.reset, label: 'Reset' },
    ];
  }
  if (seat === 0) {
    const k = INPUT.keyBindings;
    const drive = [k.throttle, k.steerLeft, k.brake, k.steerRight].map(formatKeyCode).join(' ');
    return [
      { keys: drive, label: 'Drive' },
      { keys: formatKeyCode(k.handbrake), label: 'Drift' },
      { keys: formatKeyCode(k.nitro), label: 'Nitro' },
      { keys: formatKeyCode(k.reset), label: 'Reset' },
    ];
  }
  return FIXED_SEAT_CHIPS[seat] ?? [];
}

function renderSeatChips(container: HTMLElement, seat: number, padIndex: number, layout: GamepadLayout) {
  container.replaceChildren();
  for (const { keys, label } of seatControlChips(seat, padIndex, layout)) {
    const chip = el('span', 'seat-chip');
    chip.append(el('kbd', '', keys), el('em', '', label));
    container.append(chip);
  }
}

function playerLabel(i:number) {
  return el('b','seat-number','P'+(i+1));
}

function stageHeader(body:HTMLElement, n:number) {
  const header=body.querySelector('h1')!;
  const step=el('span','battle-step','Local battle   /   0'+n+'   —   03');
  header.prepend(el('span','emblem','URR'),step);
}

export function splitSetup():Screen {
  const d=savedDraft;
  let cleanup=()=>{};
  const page=screen('battle assemble','Assemble',(body,ctx)=>{
    stageHeader(body,1);
    const roster=el('section','seat-list');
    const controls=el('section','battle-options');
    const next=button('Face off  ↗',()=>ctx.nav.push(faceOff(d)),'primary');
    const layout=option('Split',['horizontal','vertical'] as const,d.splitLayout,v=>{d.splitLayout=v;},
      v=>v==='horizontal'?'Top / bottom':'Left / right');
    const tune=option('Tuning',[true,false],d.stockFairPlay,v=>{d.stockFairPlay=v;updateHelp();},
      v=>v?'Stock equal':'Garage builds');
    const help=el('p','battle-help');
    const updateHelp=()=>{
      help.textContent=d.stockFairPlay?'Stock performance for every driver. All cars and colours available.':
        'Each car uses its saved garage upgrades. All cars and colours available.';
    };
    let isolatedSeat: number | null = null;
    const mapWrap = el('section', 'assemble-kbd-map');
    const mapHead = el('div', 'assemble-map-head');
    const mapTitle = el('span', 'assemble-map-title', 'Shared keyboard zones');
    const mapBadges = el('div', 'assemble-map-badges');
    const mapSvg = el('div', 'assemble-map-svg');
    mapHead.append(mapTitle, mapBadges);
    mapWrap.append(mapHead, mapSvg);

    const renderMap = (highlight: number | null = isolatedSeat) => {
      isolatedSeat = highlight;
      mapBadges.replaceChildren();
      for (let i = 0; i < d.playerCount; i++) {
        const tag = el('b', d.pads[i] >= 0 ? 'map-seat is-pad' : 'map-seat', d.pads[i] >= 0 ? `P${i + 1} PAD` : `P${i + 1}`);
        tag.style.color = PLAYER_ACCENTS[i];
        tag.classList.toggle('is-active', highlight === i);
        mapBadges.append(tag);
      }
      mapSvg.innerHTML = renderSplitKeyboardSchematic(highlight, {
        playerCount: d.playerCount,
        p1Bindings: INPUT.keyBindings,
      });
    };

    const updateSeats=()=>{
      const pads=connectedGamepadIndices();
      const oldFocus=document.activeElement;
      const focused=Array.from(roster.querySelectorAll('button')).indexOf(oldFocus as HTMLButtonElement);
      d.pads.length=Math.min(d.pads.length,d.playerCount);
      while (d.pads.length<d.playerCount) d.pads.push(pads.find(p=>!d.pads.includes(p))??-1);
      layout.hidden=d.playerCount>2;
      roster.dataset.count=String(d.playerCount);
      roster.replaceChildren();
      const rows:ReturnType<typeof option<number>>[]=[];
      const chipLists:HTMLElement[]=[];
      const padLayout=ctx.settings.gamepadLayout;
      for (let i=0;i<d.playerCount;i++) {
        const strip=el('section','seat-row');
        strip.style.setProperty('--seat',PLAYER_ACCENTS[i]);
        const keys=el('div','seat-keys');
        renderSeatChips(keys,i,d.pads[i],padLayout);
        const values=[...new Set([-1,...pads,...d.pads])];
        const entry=option('P'+(i+1),values,d.pads[i],pad=>{
          assignPad(d.pads,i,pad);
          rows.forEach((r,j)=>{
            r.set(d.pads[j]);
            renderSeatChips(chipLists[j],j,d.pads[j],padLayout);
          });
          renderMap(isolatedSeat);
        },pad=>pad<0?'Keyboard':'Pad '+(pad+1)+(pads.includes(pad)?' + keys':' offline'));
        entry.addEventListener('focus',()=>renderMap(i));
        entry.addEventListener('blur',()=>{ if(isolatedSeat===i) renderMap(null); });
        strip.addEventListener('pointerenter',()=>{ if(!document.body.classList.contains('kbd-nav')) renderMap(i); });
        strip.addEventListener('pointerleave',()=>{ if(isolatedSeat===i) renderMap(null); });
        rows.push(entry);
        chipLists.push(keys);
        strip.append(entry,keys);
        roster.append(strip);
      }
      if (focused>=0) (rows[focused]??next).focus();
      renderMap(focused>=0 && focused<d.playerCount ? focused : null);
      roster.append(mapWrap,el('p','battle-help',d.playerCount===4?'P4 needs a number pad or controller. Shared keyboards may drop simultaneous presses.':
        'Use the keyboard together or press a button on each gamepad. Assign pads with the arrows.'));
    };
    const count=option('Players',[2,3,4],d.playerCount,n=>{
      d.playerCount=n;
      d.aiCount=Math.min(d.aiCount,8-n);
      updateSeats();
    },n=>n+' drivers');
    controls.append(count,layout,tune,help);
    body.append(controls,roster,next);
    count.autofocus=true;
    updateHelp();
    updateSeats();
    const connected=()=>{
      const pads=connectedGamepadIndices();
      const free=d.pads.indexOf(-1);
      const pad=pads.find(p=>!d.pads.includes(p));
      if (free>=0 && pad!==undefined) d.pads[free]=pad;
      updateSeats();
    };
    window.addEventListener('gamepadconnected',connected);
    window.addEventListener('gamepaddisconnected',updateSeats);
    cleanup=()=>{
      window.removeEventListener('gamepadconnected',connected);
      window.removeEventListener('gamepaddisconnected',updateSeats);
    };
  }, undefined, { opaque: true });
  return {...page,unmount(){cleanup();page.unmount();}};
}

function makeFighter(i:number, d:SplitSetupDraft, ctx:Context, check:()=>void) {
  const choice=d.playerChoices[i];
  const card=el('section','fighter');
  card.style.setProperty('--seat',PLAYER_ACCENTS[i]);
  card.dataset.seat=String(i+1);
  const meta=el('div','fighter-meta');
  const crest=el('span','fighter-crest');
  const spec=el('span','fighter-spec');
  meta.append(playerLabel(i),crest,spec);
  const ink=el('div','fighter-car');
  const swatches=el('div','fighter-inks');
  const stats=el('div','fighter-stats');
  const ready=button('Ready',()=>act('confirm'),'fighter-ready');
  ready.setAttribute('aria-label','P'+(i+1)+' Ready');
  const instructions=el('span','fighter-keys',keyLabels[i]+(d.pads[i]>=0?'   ·   Pad '+(d.pads[i]+1):''));
  const car=option('Car',ROSTER,choice.carId,v=>{
    choice.carId=v;
    drawCar();
    ctx.playGarageSfx?.('blip',v);
  },v=>getCar(v).name);
  const paint=option('Paint',PAINTS.map(p=>p.id),choice.paintId,v=>{
    choice.paintId=v;
    drawPaint();
    ctx.playGarageSfx?.('paint',choice.carId);
  },v=>PAINTS.find(p=>p.id===v)!.name);
  ready.dataset.noUiConfirm='';
  const chips=PAINTS.map(p=>{
    const chip=button('',()=>paint.select(p.id));
    chip.tabIndex=-1;
    chip.dataset.noUiConfirm='';
    chip.style.setProperty('--chip',paintHex(p.id));
    chip.title=p.name;
    chip.setAttribute('aria-label',p.name);
    swatches.append(chip);
    return chip;
  });
  card.append(meta,ink,car,paint,swatches,stats,ready,instructions);
  function drawPaint(){
    paint.setAttribute('aria-label','P'+(i+1)+' paint: '+PAINTS.find(p=>p.id===choice.paintId)?.name);
    ink.style.setProperty('--paint',paintHex(choice.paintId));
    chips.forEach((c,j)=>c.classList.toggle('chosen',PAINTS[j].id===choice.paintId));
  }
  function drawCar(){
    const make=MARQUES[choice.carId];
    crest.innerHTML=make?`<svg viewBox="0 0 65 34" aria-hidden="true"><path d="${make[1]}"/></svg>${make[0]}`:'';
    ink.innerHTML=battleCar(choice.carId);
    const name=getCar(choice.carId).name;
    const { prefix, badge: badgeText } = splitCarNameBadge(name);
    const badge=badgeText?el('span','model-badge',badgeText):null;
    car.setAttribute('aria-label','P'+(i+1)+' car: '+name);
    const title=car.querySelector('strong')!;
    // Preserve the option's text node so set()/select() still work on the next change.
    title.firstChild!.textContent=prefix;
    title.querySelector('.model-badge')?.remove();
    if(badge)title.append(badge);
    card.dataset.car=choice.carId;
    card.dataset.badgeStyle=getCar(choice.carId).ui.badgeStyle;
    const data=carSpecSummary(playerLoadout(d,i,ctx),d.stockFairPlay);
    spec.textContent=data.className+' / '+data.tuneLabel;
    const r=data.ratings;
    stats.replaceChildren(...[r.speed,r.acceleration,r.handling,r.drift].map((value,j)=>{
      const stat=el('span','', ['SPD','ACC','HND','DRF'][j]+' '+value);
      stat.style.setProperty('--rating',value*10+'%');
      return stat;
    }));
  }
  let locked=false;
  function act(action:Action){
    if(action==='confirm'||action==='start'||(locked&&action==='back')){
      locked=!locked;
      card.classList.toggle('locked',locked);
      ready.textContent=locked?'Ready ✓   /   Undo':'Ready';
      ready.setAttribute('aria-pressed',String(locked));
      car.disabled=paint.disabled=locked;
      chips.forEach(c=>c.disabled=locked);
      ctx.playUiSfx?.(locked?'confirm':'back');
      check();
    } else if(!locked) {
      if(action==='left'||action==='right') car.select(step(ROSTER,choice.carId,action==='right'));
      if(action==='up'||action==='down') paint.select(step(PAINTS.map(p=>p.id),choice.paintId,action==='down'));
    }
  }
  drawCar();
  drawPaint();
  return {card,act,locked:()=>locked};
}

function step(list:readonly string[],value:string,forward:boolean){
  return list[(list.indexOf(value)+(forward?1:-1)+list.length)%list.length];
}

function faceOff(d:SplitSetupDraft):Screen {
  let seats:ReturnType<typeof makeFighter>[]=[];
  let timer:number|undefined;
  let context:Context;
  const page=screen('battle faceoff','Face off',(body,ctx)=>{
    context=ctx;
    stageHeader(body,2);
    const arena=el('section','arena');
    arena.dataset.count=String(d.playerCount);
    const emblem=el('div','vs-ink');
    emblem.innerHTML=versusInk();
    const hint=el('p','battle-guide');
    const check=()=>{
      window.clearTimeout(timer);
      const n=seats.filter(s=>s.locked()).length;
      const all=n===d.playerCount;
      arena.classList.toggle('all-ready',all);
      hint.textContent=all?'Grid locked   //   Circuit select ↗':
        `Car   /   Paint   /   Ready      ·      Pad   ◀ ▶   /   ▲ ▼   /   A      ·      ${n} of ${d.playerCount} ready`;
      if(all) timer=window.setTimeout(()=>ctx.nav.push(destination(d)),850);
    };
    seats=Array.from({length:d.playerCount},(_,i)=>makeFighter(i,d,ctx,check));
    arena.append(...seats.map(s=>s.card),emblem);
    body.append(arena,hint);
    check();
  }, undefined, { opaque: true });
  return {
    opaque: page.opaque,
    mount(root,ctx){
      page.mount(root,ctx);
      root.querySelector('footer button:nth-child(2)')?.remove();
    },
    onSeatKey(code,repeat){
      const cmd=seatKey(code,seats.length);
      if(!cmd) return false;
      if(!repeat||cmd.action!=='confirm') seats[cmd.seat].act(cmd.action);
      return true;
    },
    onInput(action){
      const i=context.device==='keyboard'?-1:d.pads.indexOf(context.device);
      if(context.device!=='keyboard' && i<0) return;
      if(action==='back' && !seats[i]?.locked()) page.onInput('back');
      else seats[i]?.act(action);
    },
    unmount(){window.clearTimeout(timer);seats=[];page.unmount();}
  };
}

function destination(d:SplitSetupDraft):Screen {
  let panel:HTMLElement;
  const page=screen('destination local-grid','Circuit select',(body,ctx)=>{
    panel=body;
    stageHeader(body,3);
    const tracks=TRACKS.filter(t=>t.selectable||ctx.dev);
    d.trackId=tracks.find(t=>t.id===(d.trackId??ctx.trackId))?.id??tracks[0].id;
    d.laps??=typeof ctx.options.laps==='number'?ctx.options.laps:getTrackDef(d.trackId).defaultLaps;
    d.difficulty??=ctx.settings.defaultDifficulty;
    const start=()=>ctx.start({
      ...buildMultiplayerSetup({
        trackId:d.trackId!,players:d.playerChoices.slice(0,d.playerCount).map((ch,i)=>({
          label:'P'+(i+1),carId:ch.carId,loadout:playerLoadout(d,i,ctx),
        })),
        laps:d.laps!,aiCount:d.aiCount,difficulty:d.difficulty!,look:d.look,
        mpCatchup:d.mpCatchup,splitLayout:d.splitLayout,
      }),
      localPads:[...d.pads],
    });
    const look=atlas(body,tracks,ctx,start,{trackId:d.trackId,look:d.look,preview:id=>{d.trackId=id;}});
    const rules=el('section','grid-rules');
    const ai=Array.from({length:9-d.playerCount},(_,i)=>i);
    rules.append(el('b','',d.playerCount+'P / '+(d.stockFairPlay?'Stock':'Garage')),
      option('Laps',[1,2,3,4,5,6,7,8,9,10],d.laps,n=>{d.laps=n;}),
      option('Rivals',ai,d.aiCount,n=>{d.aiCount=n;}),
      option('Pace',difficulties,d.difficulty,v=>{d.difficulty=v;}),
      option('Light',LOOK_PRESET_IDS,d.look,v=>{d.look=v;look(v);},v=>LOOK_LABELS[v]),
      option('Catch-up',[false,true],d.mpCatchup,v=>{d.mpCatchup=v;}));
    body.querySelector('.atlas-index')!.before(rules);
  }, undefined, { opaque: true });
  return {...page,onInput(action){
    const active=document.activeElement;
    const ticket=panel.querySelector<HTMLButtonElement>('.track.selected');
    if(active?.matches('.track')){
      const rail=[...panel.querySelectorAll<HTMLButtonElement>('.track:enabled')];
      if(action==='up') return panel.querySelector<HTMLButtonElement>('.grid-rules button')?.focus();
      if(action==='down') return panel.querySelector<HTMLButtonElement>('.atlas-confirm')?.focus();
      if(action==='left'||action==='right'){
        const index=rail.indexOf(active as HTMLButtonElement);
        return rail[(index + rail.length + (action === 'left' ? -1 : 1)) % rail.length]?.focus();
      }
    }
    if(active?.matches('.atlas-confirm') && (action==='up'||action==='left')) return ticket?.focus();
    if(active?.matches('.grid-rules button:last-child') && action==='down') return ticket?.focus();
    page.onInput(action);
  }};
}
