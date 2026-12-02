import { ChangeDetectionStrategy, Component, ElementRef, OnDestroy, afterNextRender, computed, input, output, viewChild } from '@angular/core';
import type { Map as MlMap } from 'maplibre-gl';
import { HIGHLIGHT_SCALE, POP_S, replayTimeline, type PopKind, type ReplayPlan } from './replay-plan';

/** Couleurs et compteurs partagés avec la barre de fin de marche (mêmes indicateurs). */
export const COLORS = { pink: ['#EC6A9C', '#8E2450'], gold: ['#F2B705', '#9A6B00'], none: ['#cfd3d8'] } as const;
export const KINDS: { key: PopKind; from: 'none' | 'pink'; to: 'pink' | 'gold'; label: string }[] = [
  { key: 'np', from: 'none', to: 'pink', label: 'parcourues' },
  { key: 'pg', from: 'pink', to: 'gold', label: "passées à l'or" },
  { key: 'ng', from: 'none', to: 'gold', label: "validées d'un coup" },
];

/** Un compteur : les 3 des rues, toujours ; ceux des parcs (🌳), seulement s'ils valent au moins 1. */
export interface Counter {
  id: string;
  kind: PopKind;
  park: boolean;
  from: 'none' | 'pink';
  to: 'pink' | 'gold';
  label: string;
  count: number;
}

/** Libellé d'un compteur de parcs : « parc rose », « parcs dorés »… */
function parkLabel(to: 'pink' | 'gold', n: number): string {
  return `parc${n > 1 ? 's' : ''} ${to === 'gold' ? 'doré' : 'rose'}${n > 1 ? 's' : ''}`;
}

export function countersOf(streets: Record<PopKind, number>, parks: Partial<Record<PopKind, number>> | undefined): Counter[] {
  const out: Counter[] = KINDS.map((k) => ({ id: k.key, kind: k.key, park: false, from: k.from, to: k.to, label: k.label, count: streets[k.key] }));
  for (const k of KINDS) {
    const n = parks?.[k.key] ?? 0;
    if (n > 0) out.push({ id: `p${k.key}`, kind: k.key, park: true, from: k.from, to: k.to, label: parkLabel(k.to, n), count: n });
  }
  return out;
}
const COMET = '#7C4DFF';
/** Trace réelle laissée par la comète : le bleu de la marche en cours (clair sur fond sombre). */
const TRAIL = ['#1E88E5', '#4FC3F7'] as const;
/** Longueur de la queue de la comète, en pixels. */
const TAIL_PX = 70;

type Px = [number, number];

/**
 * « Revivre la marche » : une comète parcourt la trace et chaque rue gagnée
 * s'allume (ressort + halo) quand on y passe, dans sa couleur finale ; les trois
 * compteurs avancent ensemble. Dessiné sur un canevas au-dessus de la carte, qui
 * reste immobile. Ne s'interrompt pas : le calque capte tous les taps.
 */
@Component({
  selector: 'app-replay-overlay',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <canvas #canvas></canvas>
    <div class="pills" #pills>
      @for (k of counters(); track k.id) {
        <div class="pill">
          <span class="ico">@if (k.park) { 🌳 }<i [style.background]="colors[k.from][0]"></i>›<i [style.background]="colors[k.to][0]"></i></span>
          <b [attr.data-kind]="k.id">+0</b>
          <small>{{ k.label }}</small>
        </div>
      }
    </div>
  `,
  styles: `
    :host { position: absolute; inset: 0; z-index: 30; touch-action: none; }
    canvas { position: absolute; inset: 0; width: 100%; height: 100%; }
    .pills {
      position: absolute; left: 12px; right: 12px; bottom: calc(env(safe-area-inset-bottom) + 100px);
      display: flex; flex-wrap: wrap; justify-content: center; gap: 8px; transition: opacity .4s;
    }
    .pill {
      display: flex; flex-direction: column; align-items: center; gap: 3px; flex: 0 1 112px;
      background: #fff; border-radius: 16px; padding: 8px 6px 7px; box-shadow: 0 4px 14px #0003; color: #263238;
    }
    .ico { display: flex; align-items: center; gap: 3px; font-size: 11px; color: #90a4ae; }
    .ico i { display: inline-block; width: 16px; height: 6px; border-radius: 3px; }
    b { font-size: 22px; line-height: 1; display: inline-block; }
    small { font-size: 10.5px; color: #78909c; white-space: nowrap; }
  `,
})
export class ReplayOverlay implements OnDestroy {
  readonly map = input.required<MlMap>();
  readonly plan = input.required<ReplayPlan>();
  readonly dark = input(false);
  readonly done = output<void>();

  protected readonly colors = COLORS;
  /** Compteurs de l'animation (ceux des parcs seulement si la marche en a changé un). */
  protected readonly counters = computed(() => countersOf(this.plan().counts, this.plan().parkCounts));
  private readonly canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('canvas');
  private readonly pills = viewChild.required<ElementRef<HTMLDivElement>>('pills');
  private frame = 0;

  constructor() {
    afterNextRender(() => this.run());
  }

  ngOnDestroy(): void {
    cancelAnimationFrame(this.frame);
  }

  private run(): void {
    const map = this.map(), plan = this.plan(), tl = replayTimeline(plan);
    const canvas = this.canvas().nativeElement;
    // Plafond à ×2 : au-delà, le canevas plein écran coûte cher sans gain visible.
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const W = canvas.clientWidth, H = canvas.clientHeight;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    const g = canvas.getContext('2d')!;
    // Rues dont l'animation est finie : dessinées UNE fois sur un calque fixe, recopié à chaque image.
    const settled = document.createElement('canvas');
    settled.width = canvas.width;
    settled.height = canvas.height;
    const gs = settled.getContext('2d')!;
    gs.setTransform(dpr, 0, 0, dpr, 0, 0);
    const glowSprite = cometSprite();
    // Trace bleue derrière la comète : chaque morceau parcouru est ajouté UNE fois à son calque.
    const trail = document.createElement('canvas');
    trail.width = canvas.width;
    trail.height = canvas.height;
    const gt = trail.getContext('2d')!;
    gt.setTransform(dpr, 0, 0, dpr, 0, 0);
    gt.lineCap = gt.lineJoin = 'round';
    let trailUpTo = 0; // indice du dernier point déjà tracé
    // La carte ne bouge pas pendant l'animation : on projette une seule fois.
    const project = (p: [number, number]): Px => {
      const q = map.project(p);
      return [q.x, q.y];
    };
    const trace = plan.trace.map(project);
    const pops = plan.pops.map((p, i) => {
      const lines = p.lines.map((l) => l.map(project));
      return { ...p, lines, lengths: lines.map(pathLength), t0: tl.popAt[i], done: false };
    });
    const z = map.getZoom();
    const w = lineWidth(z, 6), wc = lineWidth(z, 8);
    const dark = this.dark();
    // Compteurs : « np », « pg », « ng » pour les rues, « pnp »… pour les parcs.
    const list = this.counters();
    const counters = new Map<string, HTMLElement>();
    for (const el of this.pills().nativeElement.querySelectorAll<HTMLElement>('b[data-kind]')) counters.set(el.dataset['kind']!, el);
    const shown = new Map<string, number>();
    const lastStyle = new Map<string, string>();
    const keyOf = (p: { kind: PopKind; park?: boolean }) => `${p.park ? 'p' : ''}${p.kind}`;

    const drawStreet = (ctx: CanvasRenderingContext2D, p: (typeof pops)[number], local: number) => {
      const reveal = easeOut(local / 0.3);
      if (reveal < 0.02) return;
      // Ressort qui se pose à HIGHLIGHT_SCALE : les rues gagnées restent un peu plus épaisses.
      const spring = HIGHLIGHT_SCALE + 0.75 * Math.exp(-7 * local) * Math.cos(13 * local);
      const glow = Math.max(0, 1 - local / POP_S);
      const [color, casing] = COLORS[p.status];
      ctx.lineCap = reveal < 1 ? 'butt' : 'round';
      ctx.lineJoin = 'round';
      p.lines.forEach((line, i) => {
        const len = p.lengths[i];
        ctx.setLineDash(reveal < 1 ? [len * reveal, len + 1] : []);
        if (glow > 0) {
          // Halo sans filtre de flou (trop lent sur téléphone) : deux traits larges et transparents.
          stroke(ctx, line, color, w + 6 + 22 * (1 - glow), 0.18 * glow);
          stroke(ctx, line, color, w + 3 + 10 * (1 - glow), 0.3 * glow);
        }
        // Ombre légère, décalée vers le bas, qui apparaît en même temps que la rue.
        if (reveal >= 1) shadow(ctx, line, wc * spring, Math.min(1, local / 0.4), dark);
        stroke(ctx, line, dark ? '#000000' : casing, wc * spring, dark ? 0.6 : 0.5);
        stroke(ctx, line, color, w * spring, 1);
      });
      ctx.setLineDash([]);
    };

    const draw = (t: number) => {
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.clearRect(0, 0, canvas.width, canvas.height);
      const counts = new Map<string, number>();
      const bump = new Map<string, number>();
      for (const p of pops) {
        const local = t - p.t0;
        if (local < 0) continue;
        const key = keyOf(p);
        counts.set(key, (counts.get(key) ?? 0) + 1);
        bump.set(key, Math.max(bump.get(key) ?? 0, 1 - local / 0.35));
        if (p.done) continue;
        if (local > 1) {
          drawStreet(gs, p, 10); // état final, une fois pour toutes
          p.done = true;
        }
      }
      g.drawImage(settled, 0, 0);
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      for (const p of pops) {
        const local = t - p.t0;
        if (local >= 0 && !p.done) drawStreet(g, p, local);
      }
      // Trace réelle : de la tête de la comète vers l'arrière, au-dessus des rues.
      if (trace.length > 1 && t >= tl.start) {
        const x = Math.min(1, (t - tl.start) / tl.travel) * (trace.length - 1);
        const i = Math.floor(x);
        if (i > trailUpTo) {
          stroke(gt, trace.slice(trailUpTo, i + 1), TRAIL[dark ? 1 : 0], 3.5, 1);
          trailUpTo = i;
        }
        g.setTransform(1, 0, 0, 1, 0, 0);
        g.drawImage(trail, 0, 0);
        g.setTransform(dpr, 0, 0, dpr, 0, 0);
        const j = Math.min(trace.length - 1, i + 1), r = x - i;
        const head: Px = [trace[i][0] + (trace[j][0] - trace[i][0]) * r, trace[i][1] + (trace[j][1] - trace[i][1]) * r];
        g.lineCap = 'round';
        stroke(g, [trace[i], head], TRAIL[dark ? 1 : 0], 3.5, 1);
      }
      this.drawComet(g, glowSprite, trace, t, tl.start, tl.travel);
      // Compteurs : un petit bond et la couleur de la rue à chaque nouvelle rue.
      for (const k of list) {
        const el = counters.get(k.id);
        if (!el) continue;
        const n = counts.get(k.id) ?? 0;
        if (shown.get(k.id) !== n) {
          el.textContent = `+${n}`;
          shown.set(k.id, n);
        }
        const b = Math.max(0, bump.get(k.id) ?? 0);
        const style = `${(1 + 0.45 * Math.sin(Math.PI * b) * b).toFixed(3)}|${b > 0 ? COLORS[k.to][1] : ''}`;
        if (style === lastStyle.get(k.id)) continue;
        lastStyle.set(k.id, style);
        const [scale, color] = style.split('|');
        el.style.transform = `scale(${scale})`;
        el.style.color = color;
      }
    };

    const started = performance.now();
    let fading = false;
    const tick = (now: number) => {
      const t = (now - started) / 1000;
      draw(t);
      if (!fading && t >= tl.end - 0.4) {
        fading = true;
        this.pills().nativeElement.style.opacity = '0';
      }
      if (t >= tl.end) {
        this.done.emit();
        return;
      }
      this.frame = requestAnimationFrame(tick);
    };
    this.frame = requestAnimationFrame(tick);
  }

  /** Comète : tête blanche dans un halo violet, queue effilée qui s'efface. */
  private drawComet(g: CanvasRenderingContext2D, sprite: HTMLCanvasElement, trace: Px[], t: number, start: number, travel: number): void {
    if (trace.length < 2 || t < start) return;
    const fade = t > start + travel ? Math.max(0, 1 - (t - start - travel) / 0.5) : 1;
    if (fade <= 0) return;
    const f = Math.min(1, (t - start) / travel);
    const x = f * (trace.length - 1), i = Math.floor(x), j = Math.min(trace.length - 1, i + 1), r = x - i;
    const head: Px = [trace[i][0] + (trace[j][0] - trace[i][0]) * r, trace[i][1] + (trace[j][1] - trace[i][1]) * r];
    // Queue : les TAIL_PX derniers pixels parcourus.
    const tail: Px[] = [head];
    let acc = 0;
    for (let k = i; k >= 0 && acc < TAIL_PX; k--) {
      const prev = tail[tail.length - 1];
      acc += Math.hypot(trace[k][0] - prev[0], trace[k][1] - prev[1]);
      tail.push(trace[k]);
    }
    g.lineCap = 'round';
    for (let k = 0; k < tail.length - 1; k++) {
      const s = 1 - k / (tail.length - 1);
      const seg = [tail[k], tail[k + 1]];
      stroke(g, seg, COMET, 3 + 11 * s, 0.22 * s * fade);
      stroke(g, seg, '#ffffff', 1 + 6 * s, 0.9 * s * fade);
    }
    // Halo : image préparée une fois (dégradé radial), pas de flou à chaque image.
    g.globalAlpha = fade;
    g.drawImage(sprite, head[0] - SPRITE_R, head[1] - SPRITE_R, SPRITE_R * 2, SPRITE_R * 2);
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.arc(head[0], head[1], 4.5, 0, Math.PI * 2);
    g.fill();
    g.globalAlpha = 1;
  }
}

/** Rayon du halo de la comète (px CSS). */
const SPRITE_R = 22;

/** Halo violet de la comète, dessiné une fois (dégradé radial). */
function cometSprite(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  const scale = 2;
  c.width = c.height = SPRITE_R * 2 * scale;
  const g = c.getContext('2d')!;
  const m = SPRITE_R * scale;
  const grad = g.createRadialGradient(m, m, 0, m, m, m);
  grad.addColorStop(0, 'rgba(124,77,255,0.75)');
  grad.addColorStop(0.35, 'rgba(124,77,255,0.45)');
  grad.addColorStop(1, 'rgba(124,77,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, c.width, c.height);
  return c;
}

/** Ombre douce sous une rue gagnée (traits transparents superposés, sans filtre de flou). */
function shadow(g: CanvasRenderingContext2D, line: Px[], width: number, alpha: number, dark: boolean): void {
  if (alpha <= 0) return;
  g.save();
  g.translate(0, SHADOW_DY);
  const a = (dark ? 0.35 : 0.16) * alpha;
  stroke(g, line, '#000000', width + 10, a * 0.35);
  stroke(g, line, '#000000', width + 5, a * 0.5);
  stroke(g, line, '#000000', width + 1, a);
  g.restore();
}

/** Décalage de l'ombre vers le bas (px). */
export const SHADOW_DY = 2.5;

function stroke(g: CanvasRenderingContext2D, line: Px[], color: string, width: number, alpha: number): void {
  if (line.length < 2 || alpha <= 0) return;
  g.globalAlpha = alpha;
  g.strokeStyle = color;
  g.lineWidth = width;
  g.beginPath();
  g.moveTo(line[0][0], line[0][1]);
  for (let k = 1; k < line.length; k++) g.lineTo(line[k][0], line[k][1]);
  g.stroke();
  g.globalAlpha = 1;
}

function pathLength(line: Px[]): number {
  let l = 0;
  for (let k = 1; k < line.length; k++) l += Math.hypot(line[k][0] - line[k - 1][0], line[k][1] - line[k - 1][1]);
  return l;
}

const easeOut = (x: number) => 1 - Math.pow(1 - Math.min(1, Math.max(0, x)), 3);

/** Même épaisseur que les rues de la carte (interpolation exponentielle 1,6 : z12 ×0,4, z15 ×1, z18 ×2,6). */
export function lineWidth(zoom: number, base: number): number {
  const stops: [number, number][] = [[12, base * 0.4], [15, base], [18, base * 2.6]];
  if (zoom <= stops[0][0]) return stops[0][1];
  if (zoom >= stops[2][0]) return stops[2][1];
  const [a, b] = zoom < 15 ? [stops[0], stops[1]] : [stops[1], stops[2]];
  const r = (Math.pow(1.6, zoom - a[0]) - 1) / (Math.pow(1.6, b[0] - a[0]) - 1);
  return a[1] + (b[1] - a[1]) * r;
}
