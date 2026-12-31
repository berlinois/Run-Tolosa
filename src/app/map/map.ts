import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  OnDestroy,
  afterNextRender,
  effect,
  inject,
  Injector,
  computed,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { onBack } from '../core/back.service';
import { Capacitor } from '@capacitor/core';
import { LngLatBounds, Map as MlMap, Marker, type GeoJSONSource } from 'maplibre-gl';
import type { Feature, FeatureCollection, LineString, MultiLineString, MultiPolygon, Point, Polygon } from 'geojson';
import { LocationService } from '../core/location.service';
import type { Position } from '@capacitor/geolocation';
import { SplashService } from '../core/splash.service';
import { BASEMAPS, LABEL_FONT, basemapById, overlayInsertionPoint, streetNameLayers, loadBasemapChoice, saveBasemapChoice, type Basemap, type BasemapId } from './basemaps';
import { CoverageStore, type CoverageContext } from '../streets/coverage.store';
import { RecapCard } from '../recap/recap-card';
import { WalksUiService } from '../walks/walks-ui.service';
import { WalkEndService } from '../recap/walk-end.service';
import { RecapStore } from '../recap/recap.store';
import type { WalkRecap } from '../recap/recap.model';
import { DistrictCard } from '../streets/district-card';
import { districtMask, orientedRings } from '../streets/district-mask';
import { outOfPlayLines, type OutOfPlayFile } from '../streets/out-of-play';
import { TODO_WITH_PINK_SHARE, districtFinished, districtGoldIds, districtStats, districtTodoLines, type DistrictFilter, type DistrictKind, type DistrictStats } from '../streets/district-stats';
import { CornerStats } from '../stats/corner-stats';
import { StreetCard } from '../streets/street-card';
import { bigDistrictLabel } from '../streets/big-district-names';
import { selectStreet, type StreetSelection } from '../streets/street-selection';
import { pickWay } from '../streets/street-pick';
import { streetPieces, type StreetPiece } from '../streets/removed';
import { RemovedStore } from '../streets/removed.store';
import { PerfStore } from '../core/perf.store';
import { FOCUS_MIN_ZOOM, FOCUS_START, distM, farEnd, focusTargetAt, stepFocus, type FocusPark, type FocusState, type FocusTarget } from '../streets/focus';
import { TrackingStore } from '../tracking/tracking.store';
import { ReplayOverlay, SHADOW_DY } from '../replay/replay-overlay';
import { ParkCard } from '../parks/park-card';
import { parkPaths, parksProgress, type ParkFeature, type ParkProgress } from '../parks/park-progress';
import { TreasureStore } from '../treasures/treasure.store';
import { TreasureUiService } from '../treasures/treasure-ui.service';
import { TreasureCard } from '../treasures/treasure-card';
import { TreasureAsk } from '../treasures/treasure-ask';
import { APPROACH_FAR_M, APPROACH_NEAR_M, nearestStreetName, withArticle } from '../treasures/treasures';
import type { TreasureView } from '../treasures/treasure.store';
import { TREASURE_TAP_LAYERS, addTreasureLayers, treasureFeatures, type Approach } from '../treasures/treasure-layer';
import { HIGHLIGHT_SCALE, buildReplayPlan, highlightLines, type ReplayPlan } from '../replay/replay-plan';

const TOULOUSE_CENTER: [number, number] = [1.4442, 43.6045];
const STREET_COLOR = '#F2B705';
const STREET_CASING = '#9A6B00';
/** Rue parcourue (≥ 30 %) mais pas validée. */
const PINK_COLOR = '#EC6A9C';
const PINK_CASING = '#8E2450';
const LIVE_COLOR = '#1E88E5';
/** Comète de la position (même violet que la comète de « Revivre »). */
const COMET_COLOR = '#7C4DFF';
/** Longueur de la queue de la comète pendant une marche (m). */
const COMET_TAIL_M = 45;
/** Opacité des autres rues pendant « Revivre la marche » et en fin de marche (maquette M2 validée). */
const DIM_OPACITY = 0.18;
/** Halo de la rue du mode Focus : vert léger (validé le 14/12/2026), distinct du bleu de la rue touchée. */
const FOCUS_COLOR = '#A6E3B5';
/** Contour du quartier sélectionné : violet, pour ne pas le confondre avec la marche en cours (bleue). */
const DISTRICT_SELECTION_COLOR = '#7B1FA2';
/** Parcs : vert sapin = validé (≥ 50 % des allées), vert clair = à faire ; allées faites en vert vif. */
const PARK_DONE = '#095228';
const PARK_TODO = '#66BB6A';
/** Quartier filtré (« Faites » / « À faire ») : voile sur le fond, rues mises en valeur plus épaisses. */
const FILTER_SCALE = 1.6;
const TODO_COLOR = '#B0BEC5';
const TODO_CASING = '#37474F';
const MASK_COLOR = '#37474F';
const MASK_OPACITY = 0.45;
/** Voile au-delà du périph : plus léger que celui d'un quartier filtré (on doit encore lire la carte). */
const PERIPH_VEIL_OPACITY = 0.22;
/** Voies hors jeu : recouvertes de la couleur du fond de carte, avec un fin pointillé. */
const OUT_OF_PLAY_WASH = '#F2F2EF';
const OUT_OF_PLAY_DOTS = '#B9B5AC';
const PARK_PATH_DONE = '#43A047';
/** Vue d'ensemble : seuls les parcs avec au moins 2 km d'allées sont nommés (sinon chevauchements). */
const PARK_LABEL_MIN_PATH_M = 2000;

/** Fiche de rue ouverte pendant une marche : recalcul avec la marche en cours tous les ~20 m. */
const LIVE_STREET_REFRESH_M = 20;

@Component({
  selector: 'app-map',
  host: { '[class.trimming]': '!!trim()' },
  imports: [StreetCard, DistrictCard, RecapCard, ReplayOverlay, ParkCard, TreasureCard, TreasureAsk, CornerStats],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div #mapEl class="map"></div>

    <app-corner-stats />

    <!-- Menu des modes (maquette validée le 03/12/2026) : un bouton qui déplie une rangée vers la gauche. -->
    @if (menuOpen()) {
      <div class="menu-scrim" (click)="menuOpen.set(false)"></div>
      <div class="tray" role="menu" aria-label="Modes de la carte">
        <button type="button" class="it" role="menuitemcheckbox" [class.on]="districtMode()" [attr.aria-checked]="districtMode()" (click)="pickMode('districts')">
          <span class="r q">🗺</span><span class="l">Quartiers</span>
        </button>
        <button type="button" class="it" role="menuitemcheckbox" [class.on]="parkMode()" [attr.aria-checked]="parkMode()" (click)="pickMode('parks')">
          <span class="r p">🌳</span><span class="l">Parcs</span>
        </button>
        <button type="button" class="it" role="menuitem" (click)="pickMode('treasures')">
          <span class="r">💎</span><span class="l">Trésors</span>
        </button>
        <button type="button" class="it" role="menuitem" (click)="pickMode('basemap')">
          <span class="r">
          <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
            <path d="M12 3 2 8.5 12 14l10-5.5L12 3Z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" />
            <path d="m2 12.5 10 5.5 10-5.5M2 16.5 12 22l10-5.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" />
          </svg>
          </span><span class="l">Fond</span>
        </button>
      </div>
    }
    <button type="button" [class]="'modes ' + (menuOpen() ? 'open' : activeMode() ?? '')" (click)="menuOpen.set(!menuOpen())"
      [attr.aria-expanded]="menuOpen()" aria-label="Modes de la carte">
      @if (menuOpen()) {
        ✕
      } @else {
        @switch (activeMode()) {
          @case ('districts') { 🗺 }
          @case ('parks') { 🌳 }
          @default {
            <!-- Carte pliée : « ce que montre la carte ». -->
            <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M9 4 3 6.5v13.5l6-2.5 6 2.5 6-2.5V4l-6 2.5L9 4Z" /><path d="M9 4v13.5M15 6.5V20" />
            </svg>
          }
        }
      }
    </button>
    @if (snack(); as msg) {
      <div class="snack" role="status" (click)="snack.set(null)">{{ msg }}</div>
    }

    @if (layersOpen()) {
      <div class="backdrop" (click)="layersOpen.set(false)"></div>
      <div class="sheet" role="dialog" aria-modal="true" aria-labelledby="layers-title">
        <h2 id="layers-title">Fond de carte</h2>
        <div class="choices">
          @for (b of basemaps; track b.id) {
            <button type="button" class="choice" [class.selected]="b.id === basemap().id" (click)="selectBasemap(b.id)">
              <span class="thumb" [style.background]="b.preview"></span>
              <span>{{ b.label }}</span>
            </button>
          }
        </div>
      </div>
    }

    @if (walkId() && !replay()) {
      <!-- Mode Focus : cadre la rue où l'on marche (au-dessus du 💎 quand il est là). -->
      <button type="button" class="fab focus" [class.on]="focusActive()" [class.up]="treasureUi.fabShown()" (click)="toggleFocus()"
        [attr.aria-pressed]="focusActive()" aria-label="Mode Focus : cadrer la rue où je marche">
        <svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
          <path d="M3 8V3h5M16 3h5v5M21 16v5h-5M8 21H3v-5" /><path d="M7 17c3-1 4-8 10-9" />
        </svg>
      </button>
    }
    <button class="fab locate" type="button" (click)="locate()" [disabled]="locating()" aria-label="Me localiser">
      {{ locating() ? '…' : '📍' }}
    </button>

    @if (streetView(); as v) {
      <app-street-card [selection]="v.sel" [live]="v.live" [removable]="true" [removedCount]="selectionRemoved()" (remove)="startTrim()" (closed)="selection.set(null)" />
    }
    @if (trim(); as t) {
      <!-- Retirer des tronçons : un tap choisit un tronçon, un autre l'enlève du choix. -->
      <div class="trim-top" role="status">
        <b>Retirer des tronçons</b>
        <span>{{ t.name }} · touche un tronçon pour le choisir, retouche pour l'enlever</span>
      </div>
      <div class="trim-bar" role="dialog" aria-label="Retirer des tronçons">
        <label class="trim-all">
          <span>Toute la rue</span>
          <input type="checkbox" role="switch" [checked]="trimAll()" (change)="setTrimAll($any($event.target).checked)" />
          <i aria-hidden="true"></i>
        </label>
        <div class="trim-info">
          @if (trimChosen(); as c) {
            <b>{{ c.n }} tronçon{{ c.n > 1 ? 's' : '' }}</b> choisi{{ c.n > 1 ? 's' : '' }} · {{ c.m }} m · ne compteront plus
          } @else {
            Aucun tronçon choisi
          }
        </div>
        <div class="trim-actions">
          <button type="button" class="cancel" (click)="cancelTrim()">Annuler</button>
          <button type="button" class="go" [disabled]="!trimChosen()" (click)="applyTrim()">
            Retirer {{ trimChosen() ? trimChosen()!.n + ' tronçon' + (trimChosen()!.n > 1 ? 's' : '') : 'les tronçons' }}
          </button>
        </div>
      </div>
    }
    @if (recaps.pending(); as r) {
      @if (!tracking.shortWalk()) {
        @switch (recapGate(r.walkId)) {
          @case ('ask') { <app-treasure-ask [walkId]="r.walkId" [nearStreet]="nearStreet" (done)="markAsked(r.walkId)" (locate)="locateTreasure($event, r.trace)" /> }
          @case ('ready') { <app-recap-card [recap]="r" (closed)="closeRecap(r)" (showOnMap)="showRecapOnMap(r)" /> }
        }
      }
    }
    @if (selectedTreasure(); as t) {
      <app-treasure-card [treasure]="t" [floating]="true" [here]="here()" [reveal]="revealSelected()" (closed)="treasureUi.mapSelection.set(null)" (seen)="answerTreasure(t.id, $event)" />
    }
    @if (selectedPark(); as p) {
      <app-park-card [park]="p" (closed)="parkSelection.set(null)" />
    }
    @if (districtSelection(); as d) {
      <app-district-card [stats]="d.stats" [treasures]="districtTreasures()" [(filter)]="districtFilter" (closed)="districtSelection.set(null)" />
    }

    @if (replay(); as rp) {
      <!-- Revivre la marche : rien ne l'interrompt, pas même un tap fortuit. -->
      <div class="replay-block"></div>
      @if (rp.playing && mlMap; as m) {
        <app-replay-overlay [map]="m" [plan]="rp.plan" [dark]="basemap().dark" (done)="endReplay(rp.plan)" />
      }
    }

    @if (status(); as msg) {
      <p class="status">{{ msg }}</p>
    }
  `,
  styles: `
    :host { position: relative; display: block; height: 100%; }
    .map { position: absolute; inset: 0; }
    .fab {
      position: absolute; z-index: 5; right: 12px;
      width: 56px; height: 56px; border: 0; border-radius: 50%; font-size: 22px;
      display: grid; place-items: center;
      background: #fff; color: #37474f; box-shadow: 0 2px 6px #0004;
    }
    .locate { bottom: calc(env(safe-area-inset-bottom) + 20px); }
    :host(.trimming) app-corner-stats, :host(.trimming) .modes, :host(.trimming) .fab { display: none; }
    .trim-top {
      position: fixed; z-index: 45; left: 12px; right: 12px; top: calc(env(safe-area-inset-top) + 12px);
      padding: 10px 14px; border-radius: 14px; background: #263238; color: #fff; box-shadow: 0 3px 10px #0004;
    }
    .trim-top b { display: block; font-size: 15px; }
    .trim-top span { color: #B0BEC5; font-size: 12.5px; }
    .trim-bar {
      position: fixed; z-index: 45; left: 0; right: 0; bottom: 0; color: #263238;
      padding: 12px 14px calc(env(safe-area-inset-bottom) + 18px); background: #fff;
      border-radius: 20px 20px 0 0; box-shadow: 0 -4px 16px #0003;
    }
    .trim-all { display: flex; align-items: center; gap: 10px; padding: 4px 0 10px; border-bottom: 1px solid #eceff1; font-size: 15px; font-weight: 600; }
    .trim-all span { flex: 1; }
    .trim-all input { position: absolute; opacity: 0; pointer-events: none; }
    .trim-all i { width: 46px; height: 28px; border-radius: 14px; background: #CFD8DC; position: relative; transition: background .15s; }
    .trim-all i::after { content: ''; position: absolute; left: 3px; top: 3px; width: 22px; height: 22px; border-radius: 50%; background: #fff; box-shadow: 0 1px 3px #0004; transition: transform .15s; }
    .trim-all input:checked + i { background: #D32F2F; }
    .trim-all input:checked + i::after { transform: translateX(18px); }
    .trim-info { margin: 10px 0; font-size: 14px; color: #546E7A; }
    .trim-info b { color: #263238; }
    .trim-actions { display: flex; gap: 10px; }
    .trim-actions button { height: 48px; border-radius: 12px; font-size: 15px; font-weight: 700; }
    .trim-actions .cancel { flex: 1; border: 1.5px solid #B0BEC5; background: #fff; color: #37474F; font-weight: 600; }
    .trim-actions .go { flex: 1.4; border: 0; background: #D32F2F; color: #fff; }
    .trim-actions .go:disabled { background: #E0E0E0; color: #9E9E9E; }
    .focus { bottom: calc(env(safe-area-inset-bottom) + 156px); color: #455A64; }
    .focus.up { bottom: calc(env(safe-area-inset-bottom) + 224px); }
    .focus.on { background: #2E9E57; color: #fff; box-shadow: 0 0 0 3px #fff, 0 3px 8px #0005; }
    .modes {
      position: absolute; z-index: 12; right: 10px; top: calc(env(safe-area-inset-top) + 10px);
      width: 52px; height: 52px; border: 0; border-radius: 50%; padding: 0;
      display: grid; place-items: center; font-size: 22px;
      background: #fff; color: #37474f; box-shadow: 0 2px 6px #0004;
    }
    .modes.open { font-size: 19px; color: #546e7a; }
    .modes.districts { background: #B8505E; }
    .modes.parks { background: #095228; }
    .menu-scrim { position: absolute; inset: 0; z-index: 11; background: #0000000d; }
    .tray {
      position: absolute; z-index: 12; right: 68px; top: calc(env(safe-area-inset-top) + 6px);
      display: flex; flex-direction: row-reverse; gap: 4px; padding: 6px 8px; border-radius: 34px;
      background: #fffffff2; box-shadow: 0 4px 16px #0003; animation: tray-in 0.14s ease-out;
    }
    @keyframes tray-in { from { opacity: 0; transform: translateX(16px); } }
    .it { width: 50px; border: 0; background: none; padding: 0; display: flex; flex-direction: column; align-items: center; gap: 3px; color: #37474f; }
    .it .r { width: 42px; height: 42px; border-radius: 50%; display: grid; place-items: center; font-size: 19px; background: #eef1f3; }
    .it .l { font-size: 10.5px; font-weight: 600; color: #455a64; white-space: nowrap; }
    .it.on .r { color: #fff; }
    .it.on .r.q { background: #B8505E; box-shadow: 0 0 0 3px #B8505E40; }
    .it.on .r.p { background: #095228; box-shadow: 0 0 0 3px #09522840; }
    .it.on .l { color: #263238; font-weight: 800; }
    .snack {
      position: absolute; z-index: 15; left: 12px; right: 84px;
      bottom: calc(env(safe-area-inset-bottom) + 92px);
      padding: 9px 14px; border-radius: 10px; font-size: 13px;
      background: #263238; color: #fff; box-shadow: 0 2px 8px #0004;
      animation: snack-in 0.15s ease-out;
    }
    @keyframes snack-in { from { opacity: 0; transform: translateY(8px); } }
    .backdrop { position: fixed; inset: 0; z-index: 20; background: #0006; }
    .replay-block { position: absolute; inset: 0; z-index: 30; touch-action: none; }
    .sheet {
      position: fixed; z-index: 21; left: 0; right: 0; bottom: 0;
      padding: 18px 16px calc(env(safe-area-inset-bottom) + 18px);
      border-radius: 18px 18px 0 0; background: #fff; box-shadow: 0 -4px 16px #0003;
    }
    .sheet h2 { margin: 0 0 14px; font-size: 17px; }
    .choices { display: grid; grid-template-columns: repeat(auto-fill, minmax(88px, 1fr)); gap: 12px; }
    .choice {
      display: flex; flex-direction: column; align-items: center; gap: 6px;
      border: 0; background: none; padding: 0; font-size: 13px; color: #37474f;
    }
    .thumb { width: 72px; height: 72px; border-radius: 14px; border: 3px solid transparent; box-shadow: 0 1px 4px #0003; }
    .choice.selected .thumb { border-color: #B8505E; }
    .choice.selected { color: #B8505E; font-weight: 600; }
    .status {
      position: absolute; left: 12px; right: 84px; bottom: calc(env(safe-area-inset-bottom) + 140px);
      margin: 0; padding: 8px 10px; background: #000c; color: #fff; border-radius: 8px; font-size: 13px;
    }
  `,
})
export class MapView implements OnDestroy {
  /** Retour sur la carte : fonds de carte, fiche d'un trésor, rue, parc, quartier sélectionnés. */
  /** Retirer des tronçons : le retour annule, avant tout le reste de la carte. */
  private readonly backTrim = onBack(35, () => (this.trim() ? (this.cancelTrim(), true) : false));
  private readonly backMap = onBack(30, () => {
    if (this.removedStore.preview()) { this.removedStore.preview.set(null); return true; }
    if (this.menuOpen()) { this.menuOpen.set(false); return true; }
    if (this.layersOpen()) { this.layersOpen.set(false); return true; }
    if (this.treasureUi.mapSelection()) { this.treasureUi.mapSelection.set(null); return true; }
    if (this.selection()) { this.selection.set(null); return true; }
    if (this.parkSelection()) { this.parkSelection.set(null); return true; }
    if (this.districtSelection()) { this.districtSelection.set(null); return true; }
    return false;
  });

  private readonly mapEl = viewChild.required<ElementRef<HTMLDivElement>>('mapEl');
  private readonly location = inject(LocationService);
  protected readonly tracking = inject(TrackingStore);
  protected readonly recaps = inject(RecapStore);
  private readonly walksUi = inject(WalksUiService);
  private readonly walkEnd = inject(WalkEndService);
  private readonly injector = inject(Injector);
  private readonly splash = inject(SplashService);
  /** Position demandée dès le lancement (le GPS travaille pendant l'animation d'accueil). */
  private firstPosition: Promise<Position | null> = Promise.resolve(null);
  private map?: MlMap;
  /** Incrémenté à chaque (re)chargement de style : les calques de l'appli sont alors prêts. */
  private readonly styleReady = signal(0);
  private readonly myPosition = signal<Feature<Point> | null>(null);
  private statusTimer?: ReturnType<typeof setTimeout>;
  /** Grands quartiers (20) et petits quartiers (IRIS renommés), affichage de test. */
  private readonly bigDistricts = signal<FeatureCollection<Polygon | MultiPolygon> | null>(null);
  /** Réseaux de frontières (chaque frontière une seule fois, pour des pointillés réguliers). */
  private readonly smallBorders = signal<FeatureCollection<MultiLineString> | null>(null);
  private readonly bigBorders = signal<FeatureCollection<MultiLineString> | null>(null);
  /** Dehors du périphérique (voile), depuis periph.geojson : le jeu s'arrête au périph (23/12/2026). */
  private readonly periphOutside = signal<Feature<Polygon> | null>(null);
  /** Voies écartées dès l'extraction (hors-jeu.json), estompées avec les voies `minor`. */
  private readonly outOfPlayFile = signal<OutOfPlayFile | null>(null);
  private districtMarkers: Marker[] = [];
  /** Calques du fond de carte qui écrivent les noms de rues. */
  private baseStreetNames: string[] = [];
  /** Mini-barres des étiquettes de quartiers, mises à jour quand la couverture change. */
  private labelBars: { name: string; kind: DistrictKind; feature: Feature; el: HTMLElement; gold: HTMLElement; pink: HTMLElement }[] = [];
  private readonly labelsReady = signal(false);
  /** Mode « Parcs » : tous les parcs en évidence, avec leur nom. */
  protected readonly parkMode = signal(false);
  /** Parcs (parcs.geojson) et parc sélectionné (id). */
  private readonly parks = signal<ParkFeature[]>([]);
  protected readonly parkSelection = signal<string | null>(null);
  /** Avancement de chaque parc, toutes marches cumulées : lu dans la couverture (une seule source). */
  private readonly parkProgress = computed(() => {
    const ctx = this.coverage.context();
    return ctx ? parksProgress(ctx.index, ctx.byStreet) : new Map<string, ParkProgress>();
  });
  protected readonly selectedPark = computed(() => {
    const id = this.parkSelection();
    return id ? this.parkProgress().get(id) ?? null : null;
  });
  private parkMarkers: Marker[] = [];
  /**
   * Mode « Rues » (03/12/2026) : un tap montre n'importe quelle voie, même jamais parcourue,
   * avec son halo de bout en bout. Exclusif avec Quartiers et Parcs ; non mémorisé (relance = éteint).
   */
  /** Menu des modes déplié (rangée vers la gauche). */
  protected readonly menuOpen = signal(false);
  /** Mode allumé, montré par le bouton du menu replié. */
  protected readonly activeMode = computed(() => (this.districtMode() ? 'districts' : this.parkMode() ? 'parks' : null));
  /** Message court en bas (« 2 tronçons retirés »). */
  protected readonly snack = signal<string | null>(null);
  private snackTimer?: ReturnType<typeof setTimeout>;
  /** Mode « grands quartiers » (interrupteur en haut à droite). */
  protected readonly districtMode = signal(false);
  /** Rue sélectionnée par un tap (feature « détail d'une rue »). */
  protected readonly selection = signal<StreetSelection | null>(null);
  /**
   * Fiche de rue pendant une marche (validé le 31/12/2026) : la couverture compte la marche en
   * cours (recalculée tous les LIVE_STREET_REFRESH_M quand une fiche est ouverte), la part gagnée
   * aujourd'hui est hachurée, et « EN DIRECT » seulement si l'on marche dans cette rue.
   * En fin de marche (jusqu'à « Terminer »), la marche est déjà comptée : seule la part gagnée reste.
   */
  private readonly liveStreet = signal<{ ctx: CoverageContext; here: number | null } | null>(null);
  private liveStreetLast: { walkId: string; ctx: CoverageContext; key: string; resumed: number; at: [number, number] } | null = null;
  protected readonly streetView = computed(() => {
    const sel = this.selection();
    if (!sel) return null;
    const st = this.tracking.status();
    const walkId = st.recording ? (st.walk?.id ?? null) : this.walkEnd.walkId();
    const live = st.recording ? this.liveStreet() : null;
    const ctx = live?.ctx ?? this.coverage.context();
    const view = (ctx && selectStreet(sel.segmentIds[0], ctx, walkId)) || sel;
    const street = ctx?.index.streetOf.get(sel.segmentIds[0]);
    return { sel: view, live: !!live && street !== undefined && live.here === street };
  });
  protected readonly removedStore = inject(RemovedStore);
  private readonly perf = inject(PerfStore);
  /** Retirer des tronçons (depuis la fiche d'une rue) : la rue découpée, et les tronçons choisis. */
  protected readonly trim = signal<{ name: string; district: string; pieces: StreetPiece[] } | null>(null);
  private readonly trimSel = signal<ReadonlySet<string>>(new Set());
  protected readonly trimAll = computed(() => {
    const t = this.trim();
    return !!t && t.pieces.length > 0 && this.trimSel().size === t.pieces.length;
  });
  protected readonly trimChosen = computed(() => {
    const t = this.trim(), sel = this.trimSel();
    if (!t || !sel.size) return null;
    const m = t.pieces.filter((p) => sel.has(p.key)).reduce((a, p) => a + p.lengthM, 0);
    return { n: sel.size, m: Math.round(m) };
  });
  /** Tronçons déjà retirés de la rue sélectionnée (même nom, même quartier). */
  protected readonly selectionRemoved = computed(() => {
    const sel = this.selection(), ctx = this.coverage.context();
    if (!sel || !ctx) return 0;
    const district = ctx.streets.byId.get(sel.segmentIds[0])?.district ?? '';
    return this.removedStore.pieces().filter((p) => p.name === sel.name && p.district === district).length;
  });
  /** Marche en cours (enregistrement actif) : seul moment où le mode Focus existe. */
  protected readonly walkId = computed(() => (this.tracking.status().recording ? this.tracking.status().walk?.id ?? null : null));
  /** Mode Focus : allumé pour la marche dont l'id est mémorisé (survit à un redémarrage de l'appli). */
  private readonly focusWalk = signal<string | null>(loadFocusWalk());
  protected readonly focusActive = computed(() => !!this.walkId() && this.focusWalk() === this.walkId());
  /** Rue (ou parc) cadrée par le mode Focus. */
  private readonly focusTarget = signal<FocusTarget | null>(null);
  private focusState: FocusState = FOCUS_START;
  /** Points de la marche déjà passés au mode Focus. */
  private focusDone = 0;
  /** Rue plus longue que l'écran : on suit ma position jusqu'à voir son autre bout. */
  private focusFollowTo: [number, number] | null = null;
  /** Carte déplacée au doigt : plus de mouvement de caméra jusqu'au prochain changement de rue. */
  private focusPaused = false;
  private readonly focusParks = computed<FocusPark[]>(() =>
    this.parks().map((f) => ({ id: f.properties.id, name: f.properties.name, rings: f.geometry.coordinates.map((poly) => poly[0] as [number, number][]) })));
  /** Quartier dont on a tapé le nom (feature « stats d'un quartier »). */
  protected readonly districtSelection = signal<{
    stats: DistrictStats; outline: Feature<MultiLineString>; ids: string[];
    /** Le trésor est-il dans ce quartier ? */
    has: (t: { lat: number; lng: number; q?: string }) => boolean;
  } | null>(null);
  /** Trésors du quartier sélectionné : trouvés / total, et par famille. */
  protected readonly districtTreasures = computed(() => {
    const d = this.districtSelection();
    if (!d) return null;
    const mine = this.treasures.all().filter((t) => !t.erased && d.has(t));
    if (!mine.length) return null;
    const fams = this.treasures.families()
      .map((f) => ({ icon: f.icon, found: mine.filter((t) => t.f === f.id && t.state.found).length, total: mine.filter((t) => t.f === f.id).length }))
      .filter((f) => f.total > 0);
    return { found: mine.filter((t) => t.state.found).length, total: mine.length, fams };
  });
  /** Rues mises en valeur dans le quartier sélectionné (boutons de sa carte de stats). */
  protected readonly districtFilter = signal<DistrictFilter>('all');
  /** Tronçons de chaque petit quartier (petits-quartiers-troncons.json). */
  private smallSegments?: Record<string, string[]>;
  private smallOutlines = new Map<string, Feature<MultiLineString>>();

  protected readonly coverage = inject(CoverageStore);
  protected readonly treasures = inject(TreasureStore);
  protected readonly treasureUi = inject(TreasureUiService);
  /** Marches dont on a déjà passé la question « vu / pas vu » de fin de marche. */
  protected readonly askedWalks = signal<string[]>([]);
  protected readonly selectedTreasure = computed(() => {
    const id = this.treasureUi.mapSelection();
    return id ? this.treasures.byId().get(id) ?? null : null;
  });
  /** Trésor sélectionné à moins de 80 m pendant une marche : son nom est révélé. */
  protected readonly revealSelected = computed(() => {
    const t = this.selectedTreasure();
    const last = this.tracking.status().recording ? this.tracking.liveTrack().at(-1) : undefined;
    return !!t && !!last && this.treasures.around(last.lat, last.lon, APPROACH_NEAR_M).some((x) => x.t.id === t.id);
  });
  /** Dernière position connue (marche en cours, sinon « me localiser »). */
  protected readonly here = computed(() => {
    const last = this.tracking.status().recording ? this.tracking.liveTrack().at(-1) : undefined;
    if (last) return { lat: last.lat, lng: last.lon };
    const c = this.myPosition()?.geometry.coordinates;
    return c ? { lat: c[1], lng: c[0] } : null;
  });
  /** Approche des trésors pendant une marche : 1 à moins de 250 m, 2 à moins de 80 m. */
  private readonly approach = computed(() => {
    const out = new Map<string, Approach>();
    const last = this.tracking.status().recording ? this.tracking.liveTrack().at(-1) : undefined;
    if (!last) return out;
    for (const { t, d } of this.treasures.around(last.lat, last.lon, APPROACH_FAR_M)) out.set(t.id, d <= APPROACH_NEAR_M ? 2 : 1);
    return out;
  }, { equal: (a, b) => a.size === b.size && [...a].every(([k, v]) => b.get(k) === v) });
  protected readonly basemaps = BASEMAPS;
  protected readonly basemap = signal<Basemap>(basemapById(loadBasemapChoice()));
  protected readonly layersOpen = signal(false);
  protected readonly locating = signal(false);
  protected readonly status = signal<string | null>(null);
  /** « Revivre la marche » en cours : cadrage (playing = false), puis animation. */
  protected readonly replay = signal<{ plan: ReplayPlan; playing: boolean } | null>(null);
  /** Rues gagnées par la dernière marche revécue, gardées plus épaisses jusqu'au prochain tap. */
  private readonly walkHighlight = signal<ReplayPlan | null>(null);

  protected get mlMap(): MlMap | undefined {
    return this.map;
  }

  constructor() {
    // Démarrage ordonné : le GPS (hors de l'appli, sans coût) tout de suite ; la carte et
    // les données seulement après l'animation d'accueil, pour qu'elle reste fluide.
    this.firstPosition = Capacitor.isNativePlatform() ? this.location.currentPosition().catch(() => null) : Promise.resolve(null);
    afterNextRender(() => {
      void this.splash.animationDone.then(() => {
        this.initMap();
        void this.treasures.load();
        this.tracking.init();
        void this.recaps.load(); // un récap pas encore vu (marche arrêtée depuis la notification) s'affichera
      });
    });

    // Rues validées (doré épais), marche en cours (bleu fin), position.
    effect(() => {
      if (!this.styleReady()) return;
      // Pendant « Revivre la marche », les rues partent de leur état d'avant la marche.
      const rp = this.replay();
      this.source('streets')?.setData(rp ? rp.plan.before : this.coverage.coveredLines());
    });
    // Marche revécue ou en fin de marche : tout le reste s'estompe (voile, autres rues pâlies,
    // noms masqués) pour que la trace et les rues gagnées ressortent.
    effect(() => {
      const map = this.map;
      if (!this.styleReady() || !map?.getLayer('walk-veil')) return;
      const on = this.replay() !== null || this.walkHighlight() !== null;
      const dark = this.basemap().dark;
      map.setLayoutProperty('walk-veil', 'visibility', on ? 'visible' : 'none');
      map.setPaintProperty('streets', 'line-opacity', on ? DIM_OPACITY : 0.92);
      map.setPaintProperty('streets-casing', 'line-opacity', on ? DIM_OPACITY : dark ? 0.6 : 0.5);
      if (map.getLayer('street-names')) map.setLayoutProperty('street-names', 'visibility', on ? 'none' : 'visible');
    });
    // Noms des rues colorées : écrits par l'appli (blanc, liseré de la couleur foncée de la rue),
    // et masqués sur le fond de carte pour ne pas apparaître deux fois.
    effect(() => {
      if (!this.styleReady() || !this.map) return;
      const { lines, names } = this.coverage.namedLines();
      this.source('street-names')?.setData(lines);
      const hidden = ['case', ['in', ['get', 'name'], ['literal', names]], 0, 1] as never;
      for (const id of this.baseStreetNames) this.map.setPaintProperty(id, 'text-opacity', hidden);
    });
    effect(() => {
      if (!this.styleReady()) return;
      this.source('live')?.setData(this.tracking.liveLine());
    });
    // Au-delà du périph : voile gris (le jeu s'arrête au périph, 23/12/2026).
    effect(() => {
      if (!this.styleReady()) return;
      const out = this.periphOutside();
      if (out) this.source('periph-veil')?.setData(out);
    });
    // Voies hors jeu estompées (option C) : recalculées quand l'index change (tronçon retiré ou remis).
    effect(() => {
      if (!this.styleReady()) return;
      const ctx = this.coverage.context();
      this.source('out-of-play')?.setData(outOfPlayLines(ctx?.index ?? null, ctx?.streets ?? null, this.outOfPlayFile()));
    });
    effect(() => {
      if (!this.styleReady()) return;
      const d = this.smallBorders();
      if (d) this.source('districts')?.setData(d);
      const bb = this.bigBorders();
      if (bb) this.source('districts-big-lines')?.setData(bb);
      const b = this.bigDistricts();
      if (b) this.source('districts-big')?.setData(b);
    });
    // Fiche de rue ouverte pendant une marche : couverture avec la marche en cours, tous les ~20 m.
    effect(() => {
      const sel = this.selection(), st = this.tracking.status(), ctx = this.coverage.context();
      const points = this.tracking.liveTrack(), resumed = this.tracking.resumed();
      const walk = st.recording ? st.walk : null;
      if (!sel || !walk || !ctx || points.length === 0) {
        this.liveStreetLast = null;
        this.liveStreet.set(null);
        return;
      }
      // Écran éteint ou appli en fond : rien ; le retour dans l'appli relit la marche et recalcule.
      if (document.visibilityState === 'hidden') return;
      untracked(() => {
        const p = points[points.length - 1];
        const at: [number, number] = [p.lon, p.lat];
        const key = sel.segmentIds[0], l = this.liveStreetLast;
        if (l && l.walkId === walk.id && l.ctx === ctx && l.key === key && l.resumed === resumed && distM(l.at, at) < LIVE_STREET_REFRESH_M) return;
        this.liveStreetLast = { walkId: walk.id, ctx, key, resumed, at };
        const liveCtx = this.coverage.withLive(walk.id, points);
        const here = focusTargetAt(ctx, at, [])?.key;
        this.liveStreet.set(liveCtx ? { ctx: liveCtx, here: here?.startsWith('rue:') ? Number(here.slice(4)) : null } : null);
      });
    });
    // Rue sélectionnée : halo bleu sur toute la rue, couleur seulement sur les mètres parcourus.
    effect(() => {
      if (!this.styleReady()) return;
      const sel = this.streetView()?.sel ?? null;
      const empty = { type: 'FeatureCollection' as const, features: [] };
      this.source('selection-halo')?.setData(sel ? sel.halo : empty);
      this.source('selection-parts')?.setData(sel ? sel.parts : empty);
      const filter = sel ? (['!', ['in', ['get', 'id'], ['literal', sel.segmentIds]]] as never) : null;
      for (const id of ['streets', 'streets-casing']) if (this.map?.getLayer(id)) this.map.setFilter(id, filter);
    });
    // Avancement de chaque quartier dans sa mini-barre (recalculé à chaque nouvelle marche).
    effect(() => {
      const ctx = this.coverage.context();
      if (!this.labelsReady() || !ctx) return;
      const bigIds = new Map<string, string[]>();
      for (const s of ctx.streets.segments) {
        if (s.district) (bigIds.get(s.district) ?? bigIds.set(s.district, []).get(s.district)!).push(s.id);
      }
      for (const l of this.labelBars) {
        const ids = l.kind === 'small' ? this.smallSegments?.[l.name] ?? [] : bigIds.get(l.name) ?? [];
        const st = districtStats(l.name, l.kind, ids, ctx);
        // En rues (14/12/2026), comme la fiche du quartier et le coin des stats.
        const pct = (n: number) => (st.streets > 0 ? (n / st.streets) * 100 : 0);
        // Un minimum visible dès qu'on a commencé, sinon 0,5 % ne se verrait pas.
        const shown = (v: number) => (v > 0 ? Math.max(v, 4) : 0);
        l.gold.style.width = `${shown(pct(st.goldStreets))}%`;
        l.pink.style.width = `${shown(pct(st.pinkStreets))}%`;
        l.el.classList.toggle('finished', districtFinished(st));
      }
    });
    // « Quartier le plus avancé » (bloc Toulouse de Mes marches) : sa fiche, comme un tap sur son nom.
    effect(() => {
      const name = this.walksUi.quartier();
      if (!name || !this.labelsReady() || !this.coverage.context()) return;
      untracked(() => {
        this.walksUi.quartier.set(null);
        const l = this.labelBars.find((x) => x.kind === 'small' && x.name === name);
        if (l) this.selectDistrict(name, 'small', l.feature);
      });
    });
    // Menu « ⋯ » ouvert : comme un tap en dehors, sans rien sélectionner (pas pendant le retrait de tronçons).
    effect(() => {
      if (!this.walksUi.closeMapCards()) return;
      untracked(() => {
        this.walksUi.closeMapCards.set(false);
        if (this.trim()) return;
        this.closeTapCards();
        this.treasureUi.mapSelection.set(null);
        this.parkSelection.set(null);
        this.selection.set(null);
      });
    });
    // « Voir sur la carte » depuis Mes marches : la trace de cette marche seule, cadrée.
    effect(() => {
      if (!this.styleReady()) return;
      const f = this.walksUi.focus();
      this.source('focus')?.setData(
        f ? { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: f.trace } } : { type: 'FeatureCollection', features: [] },
      );
      if (f && this.map) {
        const bounds = new LngLatBounds();
        for (const p of f.trace) bounds.extend(p);
        this.map.fitBounds(bounds, { padding: { top: 140, bottom: 140, left: 30, right: 90 }, maxZoom: 16.5, duration: 800 });
      }
    });
    effect(() => {
      if (!this.styleReady()) return;
      const h = this.walkHighlight();
      this.source('walk-highlight')?.setData(h ? highlightLines(h) : { type: 'FeatureCollection', features: [] });
      // Trace bleue de la marche mise en valeur (pendant l'animation, c'est la comète qui la dessine).
      this.source('walk-trace')?.setData(
        h && !this.replay() ? { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: h.trace } } : { type: 'FeatureCollection', features: [] },
      );
      if (h) this.showHighlight(true);
    });
    // Fin de marche : la marche reste en valeur (rues gagnées, trace) jusqu'à « Terminer ».
    effect(() => {
      const r = this.walkEnd.recap();
      const ctx = this.coverage.context();
      if (!this.styleReady() || !r || !ctx || this.replay() || this.walkHighlight()) return;
      untracked(() => {
        this.walkHighlight.set(buildReplayPlan(r.walkId, r.trace, ctx));
        this.fitTrace(r.trace);
      });
    });
    // « Terminer » / « Fermer » : la carte normale revient (ou la fin de marche, s'il y en a une).
    let endWalk: string | null = null;
    let viewedWalk: string | null = null;
    effect(() => {
      const id = this.walkEnd.walkId();
      if (endWalk && !id && untracked(this.walkHighlight)?.walkId === endWalk) this.walkHighlight.set(null);
      endWalk = id;
    });
    effect(() => {
      const id = this.walkEnd.viewedId();
      if (viewedWalk && !id && untracked(this.walkHighlight)?.walkId === viewedWalk) this.walkHighlight.set(null);
      viewedWalk = id;
    });
    effect(() => this.walksUi.replaying.set(this.replay() !== null));
    // Retour dans l'appli pendant une marche : recentrage sur la dernière position, au zoom de 📍,
    // sauf si quelque chose est ouvert (fiche, récap, animation, menu, fond de carte, Mes marches).
    effect(() => {
      if (!this.tracking.resumed()) return;
      untracked(() => {
        const last = this.tracking.status().walk ? this.tracking.liveTrack().at(-1) : undefined;
        if (!last || !this.map || !this.nothingOpen()) return;
        // Mode Focus : on recadre sa rue (le suivi des points s'en charge si elle a changé).
        const target = this.focusActive() ? this.focusState.current : null;
        if (target) {
          this.focusPaused = false;
          this.frameFocus(target, [last.lon, last.lat]);
          return;
        }
        this.map.jumpTo({ center: [last.lon, last.lat], zoom: 16 });
      });
    });
    // Question des trésors frôlés refermée (y compris toute seule, quand on répond au dernier
    // trésor montré) : on retire sa trace bleue et la bulle « à 40 m de ton passage ».
    effect(() => {
      const r = this.recaps.pending();
      const asking = !!r && !this.tracking.shortWalk() && this.recapGate(r.walkId) === 'ask';
      if (!asking) untracked(() => this.locateTreasure(null, []));
    });
    // « ✨ Revivre la marche » depuis Mes marches.
    effect(() => {
      const r = this.walksUi.replay();
      if (!r || !this.styleReady()) return;
      this.walksUi.replay.set(null);
      // Depuis Mes marches (pas la fin de marche) : la marche reste en valeur jusqu'à « Fermer ».
      untracked(() => {
        if (r.walkId !== this.walkEnd.walkId()) this.walkEnd.view(r.walkId);
        this.walksUi.lastReplayTrace.set(r.trace);
      });
      this.startReplay(r.walkId, r.trace);
    });
    // Parcs : couleur selon l'avancement (vert sapin = validé).
    effect(() => {
      if (!this.styleReady()) return;
      const progress = this.parkProgress();
      this.source('parks')?.setData({
        type: 'FeatureCollection',
        // Teinte verte dès que les allées du parc sont roses ou dorées (« validated » : nom du calque).
        features: this.parks().map((f) => ({ ...f, properties: { ...f.properties, validated: !!progress.get(f.properties.id)?.status } })),
      } as never);
    });
    // Mode Parcs : tous les parcs (sinon seulement les validés, discrets), noms des parcs.
    effect(() => {
      if (!this.styleReady()) return;
      const on = this.parkMode();
      const progress = this.parkProgress();
      this.applyParkModeStyle(on);
      this.renderParkLabels(on, progress);
    });
    // Parc sélectionné : ses allées, tronçons faits en vert, à faire en gris.
    effect(() => {
      if (!this.styleReady()) return;
      const id = this.parkSelection();
      const ctx = this.coverage.context();
      const park = id ? this.parkProgress().get(id) : undefined;
      this.source('park-paths')?.setData(park && ctx ? parkPaths(park.segmentIds, ctx.raw, ctx.streets) : { type: 'FeatureCollection', features: [] });
    });
    // Quartier sélectionné : contour en halo bleu.
    effect(() => {
      if (!this.styleReady()) return;
      const d = this.districtSelection();
      this.source('district-selection')?.setData(d ? d.outline : { type: 'FeatureCollection', features: [] });
    });
    // Quartier filtré : « Faites » grise le fond et grossit les rues dorées et roses ;
    // « À faire » grise le fond et dessine en gris épais les rues restantes du quartier.
    effect(() => {
      if (!this.styleReady() || !this.map) return;
      const d = this.districtSelection();
      const ctx = this.coverage.context();
      const filter = d ? this.districtFilter() : 'all';
      const map = this.map;
      const on = filter === 'all' ? 'none' : 'visible';
      for (const id of ['district-veil', 'district-mask', 'district-mask-edge']) map.setLayoutProperty(id, 'visibility', on);
      const lines = filter !== 'all' && d ? d.outline.geometry.coordinates : [];
      this.source('district-mask')?.setData(lines.length ? districtMask(lines) : { type: 'FeatureCollection', features: [] });
      this.source('district-mask-edge')?.setData({ type: 'MultiLineString', coordinates: orientedRings(lines) });
      // Quartier parcouru à 60 % ou plus : « À faire » montre aussi les rues roses (à finir) et cache
      // les dorées du quartier, pour ne voir que ce qui reste.
      const withPink = filter === 'todo' && !!d && d.stats.totalM > 0 && d.stats.doneM / d.stats.totalM >= TODO_WITH_PINK_SHARE;
      this.source('district-todo')?.setData(filter === 'todo' && d && ctx ? districtTodoLines(d.ids, ctx, withPink) : { type: 'FeatureCollection', features: [] });
      // Seules les rues colorées DU QUARTIER grossissent.
      const inDistrict = filter === 'done' && d ? d.ids : null;
      const hidden = withPink && d && ctx ? districtGoldIds(d.ids, ctx) : null;
      map.setPaintProperty('streets-casing', 'line-width', lineWidth(8, inDistrict, hidden));
      map.setPaintProperty('streets', 'line-width', lineWidth(6, inDistrict, hidden));
    });
    // Trésors : calques (dès que la liste des familles est là) et données.
    effect(() => {
      if (!this.styleReady() || !this.map) return;
      const fams = this.treasures.families();
      if (!fams.length) return;
      addTreasureLayers(this.map, fams, this.map.getLayer('street-names') ? 'street-names' : undefined, this.basemap().dark);
      this.source('treasures')?.setData(treasureFeatures(this.treasures.all(), this.approach()));
    });
    // Mode Quartiers : contours plus marqués, zones teintées, tous les noms.
    effect(() => {
      if (!this.styleReady()) return;
      this.applyDistrictModeStyle(this.districtMode());
    });
    // Ma position = une comète : pendant une marche, sur le dernier point reçu, avec une queue
    // le long des derniers mètres ; sinon sur la position de « me localiser », sans queue.
    effect(() => {
      if (!this.styleReady()) return;
      const empty: FeatureCollection = { type: 'FeatureCollection', features: [] };
      const pts = this.tracking.status().walk ? this.tracking.liveTrack() : [];
      const last = pts.at(-1);
      const head = last ? { type: 'Feature' as const, properties: {}, geometry: { type: 'Point' as const, coordinates: [last.lon, last.lat] } } : this.myPosition();
      this.source('me')?.setData(head ?? empty);
      this.source('me-tail')?.setData(cometTail(pts) ?? empty);
    });
    // Mode Focus : à chaque point GPS, la rue sous mes pieds (changement après 20 m) et la caméra.
    effect(() => {
      const active = this.focusActive();
      const track = active ? this.tracking.liveTrack() : [];
      const ctx = this.coverage.context();
      const parks = this.focusParks();
      if (!this.styleReady()) return;
      untracked(() => {
        if (!active || !ctx) {
          this.focusState = FOCUS_START;
          this.focusDone = 0;
          this.focusFollowTo = null;
          this.focusTarget.set(null);
          return;
        }
        const last = track.at(-1);
        if (!last) return;
        const at: [number, number] = [last.lon, last.lat];
        const before = this.focusState.current?.key;
        // Tous les points arrivés depuis le dernier passage, pas seulement le dernier : au retour
        // dans l'appli, la marche relue d'un coup peut porter des centaines de mètres sur une
        // autre rue (sinon on restait sur l'ancienne, faute d'avoir compté ses 20 m).
        if (this.focusDone > track.length) this.focusDone = 0;
        const from = Math.max(this.focusDone, track.length - FOCUS_CATCH_UP);
        for (let i = from; i < track.length; i++) {
          const q: [number, number] = [track[i].lon, track[i].lat];
          this.focusState = stepFocus(this.focusState, q, focusTargetAt(ctx, q, parks));
        }
        this.focusDone = track.length;
        const target = this.focusState.current;
        if (!target) return;
        if (target.key !== before) {
          this.focusTarget.set(target);
          this.focusPaused = false;
          this.frameFocus(target, at);
        } else if (!this.focusPaused) {
          if (this.focusFollowTo) this.followFocus(at);
          else this.keepInView(at);
        }
      });
    });
    effect(() => {
      if (!this.styleReady()) return;
      const t = this.focusTarget();
      this.source('focus-halo')?.setData(t
        ? { type: 'Feature', properties: {}, geometry: { type: 'MultiLineString', coordinates: t.lines } }
        : { type: 'FeatureCollection', features: [] });
    });
    // Retirer des tronçons : chaque tronçon à part (rouge pointillé si choisi), sa longueur, ses bouts.
    effect(() => {
      const map = this.map;
      if (!this.styleReady() || !map?.getLayer('trim-pieces')) return;
      const t = this.trim(), sel = this.trimSel();
      const preview = this.removedStore.preview();
      const ctx = untracked(() => this.coverage.context());
      const features: Feature<MultiLineString>[] = [];
      if (t) {
        for (const p of t.pieces) {
          const on = sel.has(p.key);
          features.push({ type: 'Feature', properties: { key: p.key, sel: on ? 1 : 0, label: `${on ? '× ' : ''}${Math.round(p.lengthM)} m` }, geometry: { type: 'MultiLineString', coordinates: p.lines } });
        }
      } else if (preview && ctx) {
        // Depuis « Tronçons retirés » : les tronçons montrés en rouge pointillé.
        const lines = preview.map((id) => ctx.streets.byId.get(id)?.coords).filter((c) => !!c);
        features.push({ type: 'Feature', properties: { key: '', sel: 1, label: '' }, geometry: { type: 'MultiLineString', coordinates: lines } });
      }
      const ends: Feature<Point>[] = t
        ? t.pieces.flatMap((p) => p.lines.flatMap((l) => [l[0], l[l.length - 1]])).map((c) => ({ type: 'Feature' as const, properties: {}, geometry: { type: 'Point' as const, coordinates: c } }))
        : [];
      this.source('trim-pieces')?.setData({ type: 'FeatureCollection', features });
      this.source('trim-ends')?.setData({ type: 'FeatureCollection', features: ends });
      map.setLayoutProperty('trim-veil', 'visibility', t || preview ? 'visible' : 'none');
    });
    // « Voir sur la carte » depuis « Tronçons retirés » : on cadre les tronçons montrés.
    effect(() => {
      const ids = this.removedStore.preview();
      const ctx = untracked(() => this.coverage.context());
      if (!ids || !ctx || !this.map) return;
      const bounds = new LngLatBounds();
      for (const id of ids) for (const c of ctx.streets.byId.get(id)?.coords ?? []) bounds.extend(c);
      if (!bounds.isEmpty()) this.map.fitBounds(bounds, { padding: { top: 140, bottom: 160, left: 40, right: 80 }, maxZoom: 18, duration: 700 });
    });
    // Fin de la marche : le mode Focus s'éteint (on oublie la marche mémorisée). Au démarrage
    // de l'appli, la marche n'est pas encore connue : on ne regarde que la fin d'une marche vue.
    let seenWalk: string | null = null;
    effect(() => {
      const id = this.walkId();
      if (seenWalk && id !== seenWalk && untracked(() => this.focusWalk()) === seenWalk) {
        this.focusWalk.set(null);
        saveFocusWalk(null);
      }
      seenWalk = id;
    });
  }

  /** Bouton barrière de la fiche : la rue découpée en tronçons, cadrée, rien de choisi. */
  protected startTrim(): void {
    const sel = this.selection(), ctx = this.coverage.context();
    if (!sel || !ctx) return;
    const pieces = streetPieces(sel.segmentIds, ctx);
    if (!pieces.length) return;
    this.trim.set({ name: sel.name, district: ctx.streets.byId.get(sel.segmentIds[0])?.district ?? '', pieces });
    this.trimSel.set(new Set());
    this.selection.set(null);
    this.snack.set(null);
    const map = this.map;
    if (!map) return;
    const bounds = new LngLatBounds();
    for (const p of pieces) for (const l of p.lines) for (const c of l) bounds.extend(c);
    map.fitBounds(bounds, { padding: { top: 110, bottom: 230, left: 40, right: 40 }, maxZoom: 19, duration: 700 });
  }

  /** Interrupteur « Toute la rue » : tout choisir, ou revenir à rien de choisi. */
  protected setTrimAll(on: boolean): void {
    const t = this.trim();
    this.trimSel.set(new Set(on && t ? t.pieces.map((p) => p.key) : []));
  }

  protected cancelTrim(): void {
    this.trim.set(null);
    this.trimSel.set(new Set());
  }

  /** « Retirer N tronçons » : enregistrés, puis la fiche de ce qui reste de la rue (s'il en reste). */
  protected applyTrim(): void {
    const t = this.trim(), sel = this.trimSel();
    if (!t || !sel.size) return;
    const chosen = t.pieces.filter((p) => sel.has(p.key));
    const rest = t.pieces.filter((p) => !sel.has(p.key));
    const now = Date.now();
    const t0 = performance.now();
    void this.removedStore.add(chosen.map((p) => ({ key: p.key, segmentIds: p.segmentIds, name: t.name, district: t.district, lengthM: p.lengthM, at: now })));
    this.cancelTrim();
    const m = Math.round(chosen.reduce((a, p) => a + p.lengthM, 0));
    this.showSnack(`${chosen.length} tronçon${chosen.length > 1 ? 's' : ''} retiré${chosen.length > 1 ? 's' : ''} (${m} m)`);
    const ctx = this.coverage.context(); // recalculé sans les tronçons retirés
    this.perf.record(`Retrait · calcul (${chosen.length} tronçon${chosen.length > 1 ? 's' : ''})`, performance.now() - t0);
    this.perf.untilPainted('Retrait · total, tap → carte à jour', t0);
    const left = rest[0]?.segmentIds[0];
    const next = left && ctx ? selectStreet(left, ctx) : null;
    this.selection.set(next);
    if (next) this.fitToSelection(next.halo.geometry.coordinates, 'app-street-card', 17.5);
  }

  protected toggleFocus(): void {
    const id = this.walkId();
    const next = this.focusActive() ? null : id;
    this.focusWalk.set(next);
    saveFocusWalk(next);
  }

  /** Zone visible pour le cadrage : sous le coin des stats, au-dessus de la barre de marche, à gauche des boutons. */
  private focusPadding(): { top: number; bottom: number; left: number; right: number } {
    const container = this.map!.getContainer().getBoundingClientRect();
    const corner = document.querySelector('app-map app-corner-stats')?.getBoundingClientRect();
    const top = Math.max(24, (corner?.bottom ?? 0) - container.top) + 16;
    const p = { top, bottom: 170, left: 24, right: 84 };
    return top + p.bottom > container.height - 80 ? { top: 24, bottom: 24, left: 16, right: 16 } : p;
  }

  /** Nouvelle rue : toute la rue à l'écran ; trop longue pour le zoom 15, on la suit depuis ma position. */
  private frameFocus(target: FocusTarget, at: [number, number]): void {
    const map = this.map;
    if (!map) return;
    const bounds = new LngLatBounds();
    for (const line of target.lines) for (const p of line) bounds.extend(p);
    if (bounds.isEmpty()) return;
    const padding = this.focusPadding();
    const cam = map.cameraForBounds(bounds, { padding, maxZoom: 17.5 });
    if (cam?.zoom !== undefined && cam.zoom >= FOCUS_MIN_ZOOM) {
      this.focusFollowTo = null;
      map.fitBounds(bounds, { padding, maxZoom: 17.5, bearing: map.getBearing(), duration: 800 });
    } else {
      this.focusFollowTo = farEnd(target.lines, at);
      map.easeTo({ center: at, zoom: FOCUS_MIN_ZOOM, padding, duration: 800 });
    }
  }

  /** Ma position à l'écran, dans la zone dégagée (hors légende, barre et boutons) ? */
  private inView(p: [number, number]): boolean {
    const map = this.map!;
    const padding = this.focusPadding();
    const { width, height } = map.getContainer().getBoundingClientRect();
    const px = map.project(p);
    return px.x >= padding.left && px.x <= width - padding.right && px.y >= padding.top && px.y <= height - padding.bottom;
  }

  /** Hors d'une rue qui compte (place, parvis), on garde la rue cadrée, mais sans me perdre de vue. */
  private keepInView(at: [number, number]): void {
    if (this.map && !this.inView(at)) this.map.easeTo({ center: at, padding: this.focusPadding(), duration: 800 });
  }

  /** Rue longue : centré sur moi, jusqu'à ce que son autre bout soit à l'écran ; ensuite la caméra ne bouge plus. */
  private followFocus(at: [number, number]): void {
    const map = this.map;
    const end = this.focusFollowTo;
    if (!map || !end) return;
    if (this.inView(end)) {
      this.focusFollowTo = null;
      this.keepInView(at);
      return;
    }
    map.easeTo({ center: at, padding: this.focusPadding(), duration: 800 });
  }

  private source(id: string): GeoJSONSource | undefined {
    return this.map?.getSource(id) as GeoJSONSource | undefined;
  }

  private initMap(): void {
    // Départ sur la dernière position connue (sinon le centre de Toulouse) : si l'accueil glisse
    // avant que le GPS réponde (démarrage lent, 9 s au plus), on ne voit pas le Capitole.
    const last = loadLastPosition();
    const map = new MlMap({
      container: this.mapEl().nativeElement,
      style: this.basemap().style,
      center: last ?? TOULOUSE_CENTER,
      zoom: last ? 16 : 15,
      attributionControl: { compact: true },
    });
    this.map = map;
    // À chaque changement de fond, MapLibre repart d'un style vierge : on remet nos calques.
    map.on('style.load', () => {
      this.addOverlays(map);
      this.styleReady.update((n) => n + 1);
    });
    void this.loadDistricts(map);
    void fetch('streets/periph.geojson')
      .then((r) => (r.ok ? r.json() : null))
      .then((fc: FeatureCollection<Polygon | MultiPolygon> | null) => {
        const g = fc?.features[0]?.geometry;
        if (!g) return;
        const rings = g.type === 'Polygon' ? [g.coordinates[0]] : g.coordinates.map((p) => p[0]);
        this.periphOutside.set(districtMask(rings));
      })
      .catch(() => undefined);
    void fetch('streets/hors-jeu.json')
      .then((r) => (r.ok ? r.json() : null))
      .then((f: OutOfPlayFile | null) => this.outOfPlayFile.set(f))
      .catch(() => undefined);
    void fetch('streets/parcs.geojson')
      .then((r) => (r.ok ? r.json() : null))
      .then((fc: { features: ParkFeature[] } | null) => this.parks.set(fc?.features ?? []))
      .catch(() => undefined);
    map.on('click', (e) => this.onMapClick(e.point.x, e.point.y));
    // Déplacer ou zoomer la carte (au doigt) remet les rues de la marche revécue à la normale.
    // Sans toucher aux données pendant le geste (ce qui saccadait) : on masque les calques
    // d'un coup (changement de visibilité, quasi gratuit), puis on vide les données une fois
    // la carte immobile.
    // Carte bougée au doigt en mode Focus : on la laisse là jusqu'à la prochaine rue.
    map.on('dragstart', () => { if (this.focusActive()) this.focusPaused = true; });
    map.on('zoomstart', (e) => { if (this.focusActive() && (e as { originalEvent?: Event }).originalEvent) this.focusPaused = true; });
    map.on('movestart', (e) => {
      if (!(e as { originalEvent?: Event }).originalEvent || !this.walkHighlight() || this.highlightPinned()) return;
      this.showHighlight(false);
      map.once('moveend', () => this.walkHighlight.set(null));
    });
    // À l'ouverture : centrer sur ma position (sans message ; Toulouse par défaut si échec),
    // puis faire glisser l'écran d'accueil une fois la carte arrivée à destination.
    map.once('load', async () => {
      const pos = await this.firstPosition;
      if (pos) {
        const lngLat: [number, number] = [pos.coords.longitude, pos.coords.latitude];
        saveLastPosition(lngLat);
        this.myPosition.set({ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: lngLat } });
        map.jumpTo({ center: lngLat, zoom: 16 });
      }
      // Attendre que les tuiles du bon endroit soient dessinées (2 s maximum).
      await Promise.race([new Promise((r) => map.once('idle', r)), new Promise((r) => setTimeout(r, 2000))]);
      this.splash.ready();
    });
  }

  protected selectBasemap(id: BasemapId): void {
    this.layersOpen.set(false);
    if (id === this.basemap().id) return;
    const next = basemapById(id);
    this.basemap.set(next);
    saveBasemapChoice(id);
    this.map?.setStyle(next.style);
  }

  private addOverlays(map: MlMap): void {
    const empty = { type: 'FeatureCollection' as const, features: [] };
    // Au-dessus de toute la géométrie du fond, sous ses textes (noms de rues lisibles).
    const beforeLabels = overlayInsertionPoint(map.getStyle().layers);
    const dark = this.basemap().dark;
    const width = lineWidth;

    const mode = this.districtMode();
    const vis = (on: boolean) => (on ? 'visible' : 'none') as 'visible' | 'none';
    // Frontières : bordeaux très foncé (contraste avec les rues roses et dorées) ; rose clair sur fond sombre.
    const border = dark ? '#F8BBD0' : '#4A1420';

    // Grands quartiers (mode « Quartiers ») : zones teintées, sous les rues dorées.
    map.addSource('districts-big', { type: 'geojson', data: empty });
    map.addLayer(
      {
        id: 'districts-big-fill',
        type: 'fill',
        source: 'districts-big',
        layout: { visibility: vis(mode) },
        paint: { 'fill-color': ['get', 'color'], 'fill-opacity': dark ? 0.28 : 0.22 },
      },
      beforeLabels,
    );
    // Parcs : sous les rues. Hors mode Parcs, seuls les parcs validés, discrets.
    map.addSource('parks', { type: 'geojson', data: empty });
    map.addLayer(
      {
        id: 'parks-fill',
        type: 'fill',
        source: 'parks',
        paint: { 'fill-color': ['case', ['get', 'validated'], PARK_DONE, PARK_TODO], 'fill-opacity': 0.3 },
      },
      beforeLabels,
    );
    map.addLayer(
      {
        id: 'parks-outline',
        type: 'line',
        source: 'parks',
        paint: { 'line-color': ['case', ['get', 'validated'], PARK_DONE, '#2E7D32'], 'line-width': 1.2, 'line-opacity': 0.6 },
      },
      beforeLabels,
    );
    // Voies hors jeu (option C, 23/12/2026) : le fond de carte les dessine comme les rues à faire.
    // On les recouvre de la couleur du fond (estompées), avec un fin pointillé : présentes, éteintes.
    // Pas sur les fonds photo et IGN (images) : un trait de couleur unie y ferait une tache.
    const bm = this.basemap().id;
    const oop = vis(bm !== 'photo' && bm !== 'ign');
    const wash = dark ? '#1E2124' : bm === 'plan' ? '#F8F4F0' : OUT_OF_PLAY_WASH;
    map.addSource('out-of-play', { type: 'geojson', data: empty });
    map.addLayer(
      {
        id: 'out-of-play-wash',
        type: 'line',
        source: 'out-of-play',
        minzoom: 13,
        layout: { 'line-cap': 'round', 'line-join': 'round', visibility: oop },
        paint: {
          'line-color': wash,
          'line-width': ['interpolate', ['exponential', 1.6], ['zoom'], 13, 1.5, 15, 4, 17, 9, 19, 18],
          'line-opacity': dark ? 0.6 : 0.72,
        },
      },
      beforeLabels,
    );
    map.addLayer(
      {
        id: 'out-of-play-dots',
        type: 'line',
        source: 'out-of-play',
        minzoom: 15,
        layout: { visibility: oop },
        paint: {
          'line-color': dark ? '#5A6066' : OUT_OF_PLAY_DOTS,
          'line-width': ['interpolate', ['linear'], ['zoom'], 15, 0.7, 18, 1.3],
          'line-dasharray': [2, 3],
        },
      },
      beforeLabels,
    );
    // Au-delà du périph : voile gris, comme le filtre d'un quartier (option B, 23/12/2026).
    map.addSource('periph-veil', { type: 'geojson', data: empty });
    map.addLayer(
      { id: 'periph-veil', type: 'fill', source: 'periph-veil', paint: { 'fill-color': dark ? '#000000' : MASK_COLOR, 'fill-opacity': dark ? 0.35 : PERIPH_VEIL_OPACITY } },
      beforeLabels,
    );
    // Voile du quartier filtré : grise tout le fond (et les parcs), sous les rues colorées.
    map.addLayer(
      {
        id: 'district-veil',
        type: 'background',
        layout: { visibility: 'none' },
        paint: { 'background-color': dark ? '#101315' : '#E6E8EA', 'background-opacity': dark ? 0.75 : 0.82 },
      },
      beforeLabels,
    );
    // Voile de la marche mise en valeur : éclaircit le fond (assombrit en sombre), sous les rues.
    map.addLayer(
      {
        id: 'walk-veil',
        type: 'background',
        layout: { visibility: 'none' },
        paint: { 'background-color': dark ? '#101315' : '#F3F1EC', 'background-opacity': dark ? 0.6 : 0.55 },
      },
      beforeLabels,
    );
    map.addSource('streets', { type: 'geojson', data: empty });
    map.addLayer(
      {
        id: 'streets-casing',
        type: 'line',
        source: 'streets',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': dark ? '#000000' : ['match', ['get', 'status'], 'gold', STREET_CASING, PINK_CASING],
          'line-width': width(8),
          'line-opacity': dark ? 0.6 : 0.5,
        },
      },
      beforeLabels,
    );
    map.addLayer(
      {
        id: 'streets',
        type: 'line',
        source: 'streets',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': ['match', ['get', 'status'], 'gold', STREET_COLOR, PINK_COLOR],
          'line-width': width(6),
          'line-opacity': 0.92,
        },
      },
      beforeLabels,
    );

    // Rues à faire du quartier filtré : même dessin que les rues colorées, en gris, plus épaisses.
    map.addSource('district-todo', { type: 'geojson', data: empty });
    map.addLayer(
      {
        id: 'district-todo-casing',
        type: 'line',
        source: 'district-todo',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': ['match', ['get', 'status'], 'pink', PINK_CASING, TODO_CASING], 'line-width': width(8 * FILTER_SCALE) },
      },
      beforeLabels,
    );
    map.addLayer(
      {
        id: 'district-todo',
        type: 'line',
        source: 'district-todo',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': ['match', ['get', 'status'], 'pink', PINK_COLOR, TODO_COLOR], 'line-width': width(6 * FILTER_SCALE) },
      },
      beforeLabels,
    );

    // Rues gagnées par la marche revécue : mêmes couleurs, un peu plus épaisses.
    map.addSource('walk-highlight', { type: 'geojson', data: empty });
    // Ombre légère et floue, décalée vers le bas, sous les rues gagnées.
    map.addLayer(
      {
        id: 'walk-highlight-shadow',
        type: 'line',
        source: 'walk-highlight',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': '#000000',
          'line-opacity': dark ? 0.4 : 0.2,
          'line-width': width(8 * HIGHLIGHT_SCALE + 4),
          'line-blur': width(3),
          'line-translate': [0, SHADOW_DY],
        },
      },
      beforeLabels,
    );
    map.addLayer(
      {
        id: 'walk-highlight-casing',
        type: 'line',
        source: 'walk-highlight',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': dark ? '#000000' : ['match', ['get', 'status'], 'gold', STREET_CASING, PINK_CASING],
          'line-width': width(8 * HIGHLIGHT_SCALE),
          'line-opacity': dark ? 0.6 : 0.5,
        },
      },
      beforeLabels,
    );
    map.addLayer(
      {
        id: 'walk-highlight',
        type: 'line',
        source: 'walk-highlight',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': ['match', ['get', 'status'], 'gold', STREET_COLOR, PINK_COLOR], 'line-width': width(6 * HIGHLIGHT_SCALE) },
      },
      beforeLabels,
    );
    // Trace de la marche mise en valeur (fin de marche, marche revécue) : le bleu de la marche en cours.
    map.addSource('walk-trace', { type: 'geojson', data: empty });
    map.addLayer(
      {
        id: 'walk-trace',
        type: 'line',
        source: 'walk-trace',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': dark ? '#4FC3F7' : LIVE_COLOR, 'line-width': 3.5 },
      },
      beforeLabels,
    );

    // Contours des quartiers au-dessus des rues dorées (sinon le doré les cache).
    // Tous les contours en pointillés : petits quartiers par défaut, grands en mode « Quartiers ».
    map.addSource('districts', { type: 'geojson', data: empty });
    map.addSource('districts-big-lines', { type: 'geojson', data: empty });
    // 21/12/2026 : trait fin et sans liseré blanc, sinon une rue qui sert de frontière
    // (avenue Raymond Naves…) paraissait blanche et pointillée au lieu de dorée.
    const dashed = (id: string, source: string, on: boolean, w: number) => {
      map.addLayer(
        { id, type: 'line', source, layout: { visibility: vis(on) }, paint: { 'line-color': border, 'line-width': w, 'line-dasharray': [3, 3] } },
        beforeLabels,
      );
    };
    dashed('districts', 'districts', !mode, 1.3);
    dashed('districts-big', 'districts-big-lines', mode, 1.8);
    // Quartier filtré : tout ce qui l'entoure est assombri, bord adouci par un trait flou
    // décalé vers l'extérieur (les anneaux du quartier tournent en sens horaire).
    map.addSource('district-mask', { type: 'geojson', data: empty });
    map.addLayer(
      { id: 'district-mask', type: 'fill', source: 'district-mask', layout: { visibility: 'none' }, paint: { 'fill-color': MASK_COLOR, 'fill-opacity': MASK_OPACITY } },
      beforeLabels,
    );
    map.addSource('district-mask-edge', { type: 'geojson', data: empty });
    map.addLayer(
      {
        id: 'district-mask-edge',
        type: 'line',
        source: 'district-mask-edge',
        layout: { visibility: 'none', 'line-join': 'round' },
        paint: { 'line-color': MASK_COLOR, 'line-opacity': MASK_OPACITY * 0.8, 'line-width': 40, 'line-blur': 30, 'line-offset': -14 },
      },
      beforeLabels,
    );
    map.addSource('district-selection', { type: 'geojson', data: empty });
    map.addLayer(
      {
        id: 'district-selection',
        type: 'line',
        source: 'district-selection',
        layout: { 'line-join': 'round' },
        paint: { 'line-color': DISTRICT_SELECTION_COLOR, 'line-width': 5, 'line-opacity': 0.7, 'line-blur': 1 },
      },
      beforeLabels,
    );

    // Rue sélectionnée : AU-DESSUS des frontières de quartiers (le halo, presque
    // opaque, ne laisse deviner qu'une trace de frontière sous la rue sélectionnée).
    // Mode Focus : la rue où l'on marche, en vert léger (la rue touchée garde le bleu).
    map.addSource('focus-halo', { type: 'geojson', data: empty });
    map.addLayer(
      {
        id: 'focus-halo',
        type: 'line',
        source: 'focus-halo',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': FOCUS_COLOR, 'line-width': width(18), 'line-blur': 1.5, 'line-opacity': 0.85 },
      },
      beforeLabels,
    );
    map.addSource('selection-halo', { type: 'geojson', data: empty });
    map.addLayer(
      {
        id: 'selection-halo',
        type: 'line',
        source: 'selection-halo',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        // Bleu clair presque opaque : frontière à peine visible dessous, et quasiment
        // pas d'assombrissement là où des morceaux du halo se superposent.
        paint: { 'line-color': '#A9D2F5', 'line-width': width(18), 'line-blur': 1.5, 'line-opacity': 0.9 },
      },
      beforeLabels,
    );
    map.addSource('selection-parts', { type: 'geojson', data: empty });
    map.addLayer(
      {
        id: 'selection-parts',
        type: 'line',
        source: 'selection-parts',
        layout: { 'line-cap': 'butt', 'line-join': 'round' },
        paint: { 'line-color': ['match', ['get', 'status'], 'gold', STREET_COLOR, PINK_COLOR], 'line-width': width(6) },
      },
      beforeLabels,
    );

    // Noms des rues colorées, au-dessus des noms du fond de carte.
    map.addSource('street-names', { type: 'geojson', data: empty });
    map.addLayer({
      id: 'street-names',
      type: 'symbol',
      source: 'street-names',
      minzoom: 14,
      layout: {
        'symbol-placement': 'line',
        'symbol-spacing': 260,
        'text-field': ['get', 'name'],
        'text-font': LABEL_FONT,
        'text-size': ['interpolate', ['linear'], ['zoom'], 14, 11, 17, 14, 19, 16] as never,
        'text-max-angle': 30,
        'text-padding': 2,
      },
      paint: {
        'text-color': '#ffffff',
        'text-halo-color': ['match', ['get', 'status'], 'gold', STREET_CASING, PINK_CASING] as never,
        'text-halo-width': 2,
      },
    });
    // Noms du fond sur les rues non parcourues : liseré blanc plus large (lisibles partout).
    this.baseStreetNames = streetNameLayers(map.getStyle().layers as never);
    if (!dark) {
      for (const id of this.baseStreetNames) {
        map.setPaintProperty(id, 'text-halo-color', '#ffffff');
        map.setPaintProperty(id, 'text-halo-width', 2);
      }
    }

    // Allées du parc sélectionné : à faire en gris (liseré blanc), faites en vert.
    map.addSource('park-paths', { type: 'geojson', data: empty });
    map.addLayer({
      id: 'park-paths-casing', type: 'line', source: 'park-paths', filter: ['==', ['get', 'done'], false],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': '#ffffff', 'line-width': width(7) },
    });
    map.addLayer({
      id: 'park-paths-todo', type: 'line', source: 'park-paths', filter: ['==', ['get', 'done'], false],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': '#90A4AE', 'line-width': width(4) },
    });
    map.addLayer({
      id: 'park-paths-done', type: 'line', source: 'park-paths', filter: ['==', ['get', 'done'], true],
      layout: { 'line-cap': 'butt', 'line-join': 'round' },
      paint: { 'line-color': PARK_PATH_DONE, 'line-width': width(5) },
    });

    map.addSource('focus', { type: 'geojson', data: empty });
    map.addLayer({
      id: 'focus-casing', type: 'line', source: 'focus',
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': '#ffffff', 'line-width': 8, 'line-opacity': 0.9 },
    });
    map.addLayer({
      id: 'focus', type: 'line', source: 'focus',
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': dark ? '#4FC3F7' : '#1E88E5', 'line-width': 4 },
    });

    map.addSource('live', { type: 'geojson', data: empty });
    map.addLayer({
      id: 'live',
      type: 'line',
      source: 'live',
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': dark ? '#4FC3F7' : LIVE_COLOR, 'line-width': 3.5 },
    });

    // Comète de ma position : queue effilée (dégradé le long de la ligne), halo violet, tête blanche.
    // Retirer des tronçons : voile, tronçons (rouge pointillé si choisis), longueurs et bouts.
    map.addLayer({ id: 'trim-veil', type: 'background', layout: { visibility: 'none' }, paint: { 'background-color': dark ? '#101315' : '#ffffff', 'background-opacity': 0.45 } });
    map.addSource('trim-pieces', { type: 'geojson', data: empty });
    map.addSource('trim-ends', { type: 'geojson', data: empty });
    map.addLayer({ id: 'trim-case', type: 'line', source: 'trim-pieces', layout: { 'line-cap': 'butt', 'line-join': 'round' }, paint: { 'line-color': '#ffffff', 'line-width': 16 } });
    map.addLayer({
      id: 'trim-pieces', type: 'line', source: 'trim-pieces', layout: { 'line-cap': 'butt', 'line-join': 'round' },
      paint: {
        'line-color': ['case', ['==', ['get', 'sel'], 1], '#D32F2F', '#546E7A'],
        'line-width': 11,
        'line-dasharray': ['case', ['==', ['get', 'sel'], 1], ['literal', [1.2, 0.6]], ['literal', [1, 0]]] as never,
      },
    });
    map.addLayer({ id: 'trim-ends', type: 'circle', source: 'trim-ends', paint: { 'circle-radius': 6, 'circle-color': '#ffffff', 'circle-stroke-color': '#37474F', 'circle-stroke-width': 2.5 } });
    map.addLayer({
      id: 'trim-labels', type: 'symbol', source: 'trim-pieces',
      layout: { 'symbol-placement': 'line-center', 'text-field': ['get', 'label'], 'text-font': LABEL_FONT, 'text-size': 13, 'text-allow-overlap': true, 'text-ignore-placement': true, 'text-offset': [0, -1.3] },
      paint: { 'text-color': ['case', ['==', ['get', 'sel'], 1], '#B71C1C', '#263238'], 'text-halo-color': '#ffffff', 'text-halo-width': 2.5 },
    });
    map.addSource('me-tail', { type: 'geojson', data: empty, lineMetrics: true });
    const tail = (alpha: number) => ['interpolate', ['linear'], ['line-progress'], 0, 'rgba(124,77,255,0)', 1, `rgba(124,77,255,${alpha})`] as never;
    map.addLayer({
      id: 'me-tail-glow', type: 'line', source: 'me-tail',
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-width': ['interpolate', ['linear'], ['line-progress'], 0, 3, 1, 22] as never, 'line-gradient': tail(0.45), 'line-blur': 3 },
    });
    map.addLayer({
      id: 'me-tail', type: 'line', source: 'me-tail',
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-width': ['interpolate', ['linear'], ['line-progress'], 0, 1.5, 1, 7] as never, 'line-gradient': ['interpolate', ['linear'], ['line-progress'], 0, 'rgba(124,77,255,0)', 0.7, 'rgba(124,77,255,0.9)', 1, 'rgba(255,255,255,1)'] as never },
    });
    map.addSource('me', { type: 'geojson', data: empty });
    map.addLayer({
      id: 'me-glow', type: 'circle', source: 'me',
      paint: { 'circle-radius': 26, 'circle-color': COMET_COLOR, 'circle-opacity': 0.5, 'circle-blur': 0.8 },
    });
    map.addLayer({
      id: 'me', type: 'circle', source: 'me',
      paint: { 'circle-radius': 8, 'circle-color': '#ffffff', 'circle-stroke-width': 3, 'circle-stroke-color': COMET_COLOR },
    });
  }

  private async loadDistricts(map: MlMap): Promise<void> {
    try {
      const [big, small, smallBorders, bigBorders, smallSegs] = (await Promise.all(
        [
          'streets/grands-quartiers.geojson',
          'streets/petits-quartiers.geojson',
          'streets/petits-quartiers-contours.geojson',
          'streets/grands-quartiers-contours.geojson',
          'streets/petits-quartiers-troncons.json',
        ].map((url) => fetch(url).then((r) => (r.ok ? r.json() : null))),
      )) as [
        FeatureCollection<Polygon | MultiPolygon> | null,
        FeatureCollection<MultiLineString> | null,
        FeatureCollection<MultiLineString> | null,
        FeatureCollection<MultiLineString> | null,
        { quartiers: Record<string, string[]> } | null,
      ];
      if (big) this.bigDistricts.set(withColors(big));
      if (smallBorders) this.smallBorders.set(smallBorders);
      if (bigBorders) this.bigBorders.set(bigBorders);
      this.smallSegments = smallSegs?.quartiers;
      for (const f of small?.features ?? []) this.smallOutlines.set(String(f.properties?.['name']), f);
      // Noms : marqueurs HTML (indépendants des polices du fond de carte), au centre visuel.
      const label = (f: Feature, kind: DistrictKind) => {
        const el = document.createElement('div');
        el.className = `district-label ${kind}`;
        const name = String(f.properties?.['name'] ?? '');
        // Nom + mini-barre de progression (doré = validé, rose = parcouru).
        const nm = document.createElement('span');
        nm.className = 'nm';
        // Grands quartiers : nom court (le nom officiel en aligne jusqu'à 8).
        const shown = kind === 'big' ? bigDistrictLabel(f.properties) : name;
        nm.textContent = shown;
        const bar = document.createElement('span');
        bar.className = 'mini';
        const gold = document.createElement('i');
        const pink = document.createElement('b');
        bar.append(gold, pink);
        // Quartier fini (31/12/2026) : étiquette « médaille », « QUARTIER FINI » à la place de la barre.
        const cap = document.createElement('span');
        cap.className = 'cap';
        cap.textContent = 'QUARTIER FINI';
        el.append(nm, bar, cap);
        this.labelBars.push({ name, kind, feature: f, el, gold, pink });
        // Tap sur le nom → stats du quartier (le tap ne descend pas jusqu'à la carte).
        el.addEventListener('click', (ev) => {
          ev.stopPropagation();
          this.selectDistrict(name, kind, f);
        });
        const { labelLon, labelLat } = f.properties as { labelLon: number; labelLat: number };
        return new Marker({ element: el }).setLngLat([labelLon, labelLat]).addTo(map);
      };
      this.districtMarkers = [
        ...(small?.features ?? []).map((f) => label(f, 'small')),
        ...(big?.features ?? []).map((f) => label(f, 'big')),
      ];
      map.on('zoom', () => this.updateDistrictLabels());
      this.updateDistrictLabels();
      this.labelsReady.set(true);
    } catch {
      // affichage de test : sans contours, la carte fonctionne normalement
    }
  }

  private updateDistrictLabels(): void {
    const map = this.map;
    if (!map) return;
    const mode = this.districtMode();
    const el = map.getContainer();
    el.classList.toggle('district-mode', mode);
    el.classList.toggle('district-labels-hidden', !mode && map.getZoom() < 13.5);
    // Mode Parcs : pas de noms de quartiers ; petits parcs nommés seulement en zoomant.
    el.classList.toggle('park-mode', this.parkMode());
    el.classList.toggle('park-minor-hidden', map.getZoom() < 14);
  }

  private applyDistrictModeStyle(mode: boolean): void {
    const map = this.map;
    if (!map?.getLayer('districts')) return;
    for (const id of ['districts']) map.setLayoutProperty(id, 'visibility', mode ? 'none' : 'visible');
    for (const id of ['districts-big', 'districts-big-fill']) map.setLayoutProperty(id, 'visibility', mode ? 'visible' : 'none');
    this.updateDistrictLabels();
  }

  /**
   * Interrupteur « Quartiers » : activé, on dézoome sur tout Toulouse et on affiche
   * les 20 grands quartiers (on peut ensuite zoomer librement) ; désactivé, on revient
   * aux petits quartiers en restant à l'endroit où l'on est.
   */
  protected toggleDistrictMode(): void {
    const map = this.map;
    if (!map) return;
    const on = !this.districtMode();
    this.districtMode.set(on);
    if (!on) return;
    this.parkMode.set(false);
    this.parkSelection.set(null);
    this.fitToulouse();
  }

  /** Bouton « Parcs » : dézoom sur Toulouse, tous les parcs en évidence avec leur nom. */
  protected toggleParkMode(): void {
    const on = !this.parkMode();
    this.parkMode.set(on);
    this.parkSelection.set(null);
    if (!on) return;
    this.districtMode.set(false);
    this.selection.set(null);
    this.districtSelection.set(null);
    this.fitToulouse();
  }

  /** Rien d'ouvert par-dessus la carte : on peut la recentrer sans gâcher ce qu'on regarde. */
  private nothingOpen(): boolean {
    return !this.selection() && !this.parkSelection() && !this.districtSelection() && !this.treasureUi.mapSelection()
      && !this.treasureUi.albumOpen() && !this.replay() && !this.walkHighlight() && !this.recaps.pending()
      && !this.walkEnd.bar() && !this.layersOpen() && !this.menuOpen() && !this.walksUi.pageOpen() && !this.walksUi.focus();
  }

  /** Un choix dans le menu des modes : il agit, puis la rangée se replie. */
  protected pickMode(what: 'districts' | 'parks' | 'treasures' | 'basemap'): void {
    this.menuOpen.set(false);
    if (what === 'districts') this.toggleDistrictMode();
    else if (what === 'parks') this.toggleParkMode();
    else if (what === 'treasures') this.openAlbum();
    else this.layersOpen.set(true);
  }

  private showSnack(msg: string): void {
    clearTimeout(this.snackTimer);
    this.snack.set(msg);
    this.snackTimer = setTimeout(() => this.snack.set(null), 2500);
  }

  private fitToulouse(): void {
    const map = this.map;
    if (!map) return;
    const bounds = new LngLatBounds();
    for (const f of this.bigDistricts()?.features ?? []) {
      const polys = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates;
      for (const poly of polys) for (const [lon, lat] of poly[0]) bounds.extend([lon, lat]);
    }
    if (bounds.isEmpty()) bounds.extend([1.35, 43.53]).extend([1.52, 43.67]); // commune de Toulouse, à défaut
    map.fitBounds(bounds, { padding: { top: 64, bottom: 96, left: 8, right: 8 }, bearing: 0, pitch: 0, duration: 900 });
  }

  private applyParkModeStyle(on: boolean): void {
    const map = this.map;
    if (!map?.getLayer('parks-fill')) return;
    const filter = on ? null : (['==', ['get', 'validated'], true] as never);
    for (const id of ['parks-fill', 'parks-outline']) map.setFilter(id, filter);
    map.setPaintProperty('parks-fill', 'fill-opacity', on ? ['case', ['get', 'validated'], 0.8, 0.55] : 0.3);
    map.setPaintProperty('parks-outline', 'line-opacity', on ? 1 : 0.6);
    // Vue d'ensemble : contour épais pour que même les petits parcs se voient ; plus fin en zoomant.
    map.setPaintProperty('parks-outline', 'line-width', on ? (['interpolate', ['linear'], ['zoom'], 11, 3.5, 14, 2, 16, 1.5] as never) : 1.2);
    this.updateDistrictLabels();
  }

  /** Noms des parcs (mode Parcs), au-dessus de chaque parc : « ✓ » si validé, sinon le % fait. */
  private renderParkLabels(on: boolean, progress: Map<string, ParkProgress>): void {
    this.parkMarkers.forEach((m) => m.remove());
    this.parkMarkers = [];
    const map = this.map;
    if (!on || !map) return;
    for (const f of this.parks()) {
      const { id, name, pathM } = f.properties;
      if (!name) continue;
      const p = progress.get(id);
      const el = document.createElement('div');
      el.className = `park-label${p?.validated ? ' ok' : ''}${pathM < PARK_LABEL_MIN_PATH_M ? ' minor' : ''}`;
      el.textContent = p?.validated ? `✓ ${name}` : name;
      const pct = p ? Math.round(p.ratio * 100) : 0;
      if (!p?.validated && pct > 0) {
        const small = document.createElement('small');
        small.textContent = ` ${pct} %`;
        el.append(small);
      }
      el.addEventListener('click', (ev) => {
        ev.stopPropagation();
        this.selectPark(id);
      });
      this.parkMarkers.push(new Marker({ element: el, anchor: 'bottom', offset: [0, -2] }).setLngLat(parkTop(f)).addTo(map));
    }
  }

  /** Tap sur un parc : zoom dessus, ses allées faites et à faire, et sa carte d'avancement. */
  private selectPark(id: string): void {
    const park = this.parks().find((f) => f.properties.id === id);
    if (!park) return;
    this.selection.set(null);
    this.districtSelection.set(null);
    this.parkSelection.set(id);
    this.fitToSelection(park.geometry.coordinates.map((poly) => poly[0]), 'app-park-card', 17.5);
  }

  private selectDistrict(name: string, kind: DistrictKind, feature: Feature): void {
    const ctx = this.coverage.context();
    if (!ctx) return;
    const ids = kind === 'small'
      ? this.smallSegments?.[name] ?? []
      : ctx.streets.segments.filter((s) => s.district === name).map((s) => s.id);
    const stats = { ...districtStats(name, kind, ids, ctx), name: kind === 'big' ? bigDistrictLabel(feature.properties) : name };
    let outline: Feature<MultiLineString>;
    if (kind === 'small') {
      outline = this.smallOutlines.get(name) ?? { type: 'Feature', properties: {}, geometry: { type: 'MultiLineString', coordinates: [] } };
    } else {
      const g = feature.geometry as Polygon | MultiPolygon;
      const rings = g.type === 'Polygon' ? g.coordinates : g.coordinates.flat();
      outline = { type: 'Feature', properties: {}, geometry: { type: 'MultiLineString', coordinates: rings } };
    }
    this.selection.set(null);
    this.districtFilter.set('all');
    const g = feature.geometry as Polygon | MultiPolygon;
    const has = kind === 'small'
      ? (t: { q?: string }) => t.q === name
      : (t: { lat: number; lng: number }) => inPolygon([t.lng, t.lat], g);
    this.districtSelection.set({ stats, outline, ids, has });
    this.fitToSelection(outline.geometry.coordinates, 'app-district-card', 16);
  }

  /**
   * Cadre la forme sélectionnée dans la partie VISIBLE de la carte : sous la
   * légende, au-dessus de la carte de stats (mesurée une fois affichée) et à
   * gauche de la colonne de boutons.
   */
  private fitToSelection(lines: number[][][], cardSelector: string, maxZoom: number): void {
    const map = this.map;
    if (!map) return;
    const bounds = new LngLatBounds();
    for (const line of lines) for (const [lon, lat] of line) bounds.extend([lon, lat]);
    if (bounds.isEmpty()) return;
    // Après le prochain rendu : la carte de stats est alors dans le DOM et mesurable.
    afterNextRender(() => {
      const container = map.getContainer().getBoundingClientRect();
      const card = document.querySelector(`${cardSelector} .card`)?.getBoundingClientRect();
      const corner = document.querySelector('app-map app-corner-stats')?.getBoundingClientRect();
      const top = Math.max(24, (corner?.bottom ?? 0) - container.top) + 16;
      const bottom = Math.max(110, card ? container.bottom - card.top : 0) + 16;
      // Si l'écran est trop petit pour ces marges, on se contente de marges minimales.
      const tooTall = top + bottom > container.height - 80;
      map.fitBounds(bounds, {
        padding: tooTall ? { top: 24, bottom: 24, left: 16, right: 16 } : { top, bottom, left: 20, right: 80 },
        maxZoom,
        duration: 700,
      });
    }, { injector: this.injector });
  }

  /** Ce que ferme tout tap sur la carte (et l'ouverture du menu « ⋯ », qui vaut un tap en dehors). */
  private closeTapCards(): void {
    this.removedStore.preview.set(null); // les tronçons montrés depuis « Tronçons retirés » s'effacent
    this.districtSelection.set(null); // les stats du quartier
    this.walksUi.focus.set(null); // la marche affichée seule
    if (!this.highlightPinned()) this.walkHighlight.set(null); // les rues mises en valeur par « Revivre la marche »
  }

  /** Tap : un trésor, un parc (mode Parcs), sinon la voie qui compte sous le doigt ; ailleurs → on désélectionne. */
  private onMapClick(x: number, y: number): void {
    const map = this.map;
    // Retirer des tronçons : un tap choisit ou enlève un tronçon, rien d'autre.
    if (this.trim()) {
      const r = 16;
      const key = map?.queryRenderedFeatures([[x - r, y - r], [x + r, y + r]], { layers: ['trim-pieces'] })[0]?.properties?.['key'] as string | undefined;
      if (key) {
        const next = new Set(this.trimSel());
        if (next.has(key)) next.delete(key);
        else next.add(key);
        this.trimSel.set(next);
      }
      return;
    }
    this.closeTapCards();
    // Tap sur un trésor (icône) : sa fiche, ou « Trésor mystère ».
    if (map?.getLayer('treasure-icons')) {
      const tr = 18;
      const hit = map.queryRenderedFeatures([[x - tr, y - tr], [x + tr, y + tr]], { layers: TREASURE_TAP_LAYERS })[0];
      const tid = hit?.properties?.['id'] as string | undefined;
      if (tid) {
        this.selection.set(null);
        this.parkSelection.set(null);
        this.treasureUi.mapSelection.set(tid);
        return;
      }
    }
    this.treasureUi.mapSelection.set(null);
    const ctx = this.coverage.context();
    if (!map || !ctx || !map.getLayer('streets')) return;
    // Mode Parcs : un tap dans un parc le sélectionne ; ailleurs, on le désélectionne.
    if (this.parkMode()) {
      const park = map.queryRenderedFeatures([x, y], { layers: ['parks-fill'] })[0];
      const id = park?.properties?.['id'] as string | undefined;
      if (id) {
        this.selectPark(id);
        return;
      }
    }
    const openPark = this.parkSelection();
    this.parkSelection.set(null);
    const r = 14; // zone de tap élargie autour du trait
    const box: [[number, number], [number, number]] = [[x - r, y - r], [x + r, y + r]];
    // Tap sur la rue déjà sélectionnée : on la garde.
    if (this.selection() && map.queryRenderedFeatures(box, { layers: ['selection-halo'] }).length) return;
    // N'importe quelle voie qui compte, même jamais parcourue (street-pick.ts) ; à côté de
    // toute voie, le tap ferme la fiche ouverte, sans message.
    const at = map.unproject([x, y]);
    const mPerPx = (40_075_016.686 * Math.cos((at.lat * Math.PI) / 180)) / (512 * 2 ** map.getZoom());
    const hit = pickWay(ctx, [at.lng, at.lat], Math.max(4, r * mPerPx));
    // Une allée : son parc (sans recadrer si c'est déjà le parc ouvert, pour pouvoir zoomer dedans).
    if (hit && 'park' in hit) {
      if (hit.park !== openPark) this.selectPark(hit.park);
      else this.parkSelection.set(openPark);
      return;
    }
    const sel = hit?.street ?? null;
    this.selection.set(sel);
    if (sel) this.fitToSelection(sel.halo.geometry.coordinates, 'app-street-card', 17.5);
  }

  /** Récap d'une marche : attendre l'examen des trésors frôlés, puis poser la question « vu / pas vu ». */
  protected recapGate(walkId: string): 'wait' | 'ask' | 'ready' {
    if (this.treasures.unavailable()) return 'ready';
    if (!this.treasures.processedWalks().has(walkId)) return 'wait';
    if (this.askedWalks().includes(walkId)) return 'ready';
    return this.treasures.pending().some((t) => t.state.graze?.walkId === walkId) ? 'ask' : 'ready';
  }

  /** « la rue Saint-Aubin » la plus proche d'un trésor (question de fin de marche). */
  protected readonly nearStreet = (t: TreasureView): string | null => {
    const ctx = this.coverage.context();
    const name = ctx ? nearestStreetName(ctx.streets.segments, t.lat, t.lng) : null;
    return name ? withArticle(name) : null;
  };
  private askMarker?: Marker;

  /**
   * Fin de marche, « 📍 Où est-il ? » : le trésor en clair (halo doré, nom), la trace de la marche,
   * et un cadrage sur le trésor et le point de passage le plus proche, au-dessus de la feuille.
   * null : on efface tout.
   */
  protected locateTreasure(t: TreasureView | null, trace: [number, number][]): void {
    const map = this.map;
    if (!map) return;
    this.askMarker?.remove();
    this.askMarker = undefined;
    if (!t && !map.getSource('ask-trace')) return;
    if (!map.getSource('ask-trace')) {
      map.addSource('ask-trace', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
      map.addLayer({ id: 'ask-trace', type: 'line', source: 'ask-trace', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': LIVE_COLOR, 'line-width': 4 } });
    }
    const src = this.source('ask-trace');
    if (!t) {
      src?.setData({ type: 'FeatureCollection', features: [] });
      return;
    }
    src?.setData({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: trace } });
    const el = document.createElement('div');
    el.className = 'ask-pin';
    const icon = this.treasures.familyById().get(t.f)?.icon ?? '💎';
    const name = document.createElement('div');
    name.className = 'ask-name';
    name.textContent = t.n;
    const small = document.createElement('small');
    small.textContent = `à ${t.state.graze?.distM ?? '?'} m de ton passage`;
    name.append(small);
    const dot = document.createElement('div');
    dot.className = 'ask-dot';
    dot.textContent = icon;
    el.append(name, dot);
    this.askMarker = new Marker({ element: el, anchor: 'bottom', offset: [0, 23] }).setLngLat([t.lng, t.lat]).addTo(map);
    // Point de la trace le plus proche du trésor : il entre dans le cadrage.
    let near = trace[0];
    let best = Infinity;
    for (const p of trace) {
      const d = Math.hypot((p[0] - t.lng) * 80_500, (p[1] - t.lat) * 111_320);
      if (d < best) { best = d; near = p; }
    }
    const bounds = new LngLatBounds([t.lng, t.lat], [t.lng, t.lat]);
    if (near) bounds.extend(near);
    afterNextRender(() => {
      const container = map.getContainer().getBoundingClientRect();
      const sheet = document.querySelector('app-treasure-ask .pop')?.getBoundingClientRect();
      const bottom = Math.max(120, sheet ? container.bottom - sheet.top : 0) + 30;
      map.fitBounds(bounds, { padding: { top: 140, bottom, left: 50, right: 80 }, maxZoom: 17.5, duration: 700 });
    }, { injector: this.injector });
  }

  protected markAsked(walkId: string): void {
    this.askedWalks.update((s) => [...s, walkId]);
  }

  protected openAlbum(): void {
    this.treasureUi.family.set(null);
    this.treasureUi.albumOpen.set(true);
  }

  protected async answerTreasure(id: string, seen: boolean): Promise<void> {
    const t = this.treasures.byId().get(id);
    if (!t) return;
    await this.treasures.answer(t, seen);
    if (seen) {
      this.treasureUi.mapSelection.set(null);
      this.treasureUi.found.set(this.treasures.byId().get(id) ?? null);
    }
  }

  /** Récap fermé : la marche passe en « fin de marche ». */
  protected closeRecap(r: WalkRecap): void {
    this.walkEnd.set(r.walkId);
    void this.recaps.markShown(r.walkId);
  }

  /** « Voir sur la carte » : ferme le récap et revit la marche (puis fin de marche). */
  protected showRecapOnMap(r: WalkRecap): void {
    this.walkEnd.set(r.walkId);
    void this.recaps.markShown(r.walkId);
    this.startReplay(r.walkId, r.trace);
  }

  /**
   * Les rues mises en valeur sont celles de la marche en fin de marche ou revécue : seuls
   * « Terminer » / « Fermer » les retirent, pas un tap ni un déplacement de la carte.
   */
  private highlightPinned(): boolean {
    const h = this.walkHighlight()?.walkId;
    return !!h && (h === this.walkEnd.walkId() || h === this.walkEnd.viewedId());
  }

  /** Cadre toute la trace d'une marche, au-dessus de la barre du bas. */
  private fitTrace(trace: [number, number][]): void {
    if (!this.map || trace.length < 2) return;
    const bounds = new LngLatBounds();
    for (const p of trace) bounds.extend(p);
    this.map.fitBounds(bounds, { padding: { top: 140, bottom: 200, left: 30, right: 30 }, maxZoom: 16.5, duration: 800 });
  }

  /**
   * Revivre une marche : cadrage sur toute la marche (rues dans leur état d'avant),
   * puis la comète parcourt la trace et les rues gagnées s'allument une à une.
   */
  private startReplay(walkId: string, trace: [number, number][]): void {
    const map = this.map;
    const ctx = this.coverage.context();
    if (!map || trace.length < 2 || this.replay()) return;
    this.selection.set(null);
    this.districtSelection.set(null);
    this.walksUi.focus.set(null);
    this.walkHighlight.set(null);
    const bounds = new LngLatBounds();
    for (const p of trace) bounds.extend(p);
    if (!ctx) {
      map.fitBounds(bounds, { padding: { top: 140, bottom: 140, left: 30, right: 90 }, maxZoom: 16.5, duration: 800 });
      return;
    }
    const plan = buildReplayPlan(walkId, trace, ctx);
    this.replay.set({ plan, playing: false });
    map.once('moveend', () => {
      // Laisser les tuiles du cadrage arriver (1,5 s au plus) avant de lancer l'animation.
      void Promise.race([new Promise((r) => map.once('idle', r)), new Promise((r) => setTimeout(r, 1500))]).then(() => {
        if (this.replay()?.plan === plan) this.replay.set({ plan, playing: true });
      });
    });
    map.fitBounds(bounds, { padding: { top: 140, bottom: 150, left: 30, right: 30 }, maxZoom: 16.5, duration: 900 });
  }

  /** Affiche ou masque les calques de mise en valeur (sans toucher à leurs données). */
  private showHighlight(on: boolean): void {
    const map = this.map;
    if (!map?.getLayer('walk-highlight')) return;
    for (const id of ['walk-highlight-shadow', 'walk-highlight-casing', 'walk-highlight', 'walk-trace']) map.setLayoutProperty(id, 'visibility', on ? 'visible' : 'none');
  }

  /** Fin de l'animation : les rues gagnées restent en valeur jusqu'au prochain tap sur la carte. */
  protected endReplay(plan: ReplayPlan): void {
    this.walkHighlight.set(plan);
    this.replay.set(null);
  }



  /** Message temporaire en bas de l'écran. */
  private flash(message: string, ms = 4000): void {
    clearTimeout(this.statusTimer);
    this.status.set(message);
    this.statusTimer = setTimeout(() => this.status.set(null), ms);
  }

  protected async locate(silent = false, animate = true): Promise<void> {
    this.locating.set(true);
    if (!silent) this.status.set(null);
    try {
      const { coords } = await this.location.currentPosition();
      const lngLat: [number, number] = [coords.longitude, coords.latitude];
      saveLastPosition(lngLat);
      this.myPosition.set({ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: lngLat } });
      // À l'ouverture, pas d'animation : la carte est déjà au bon endroit quand l'accueil glisse.
      if (animate) this.map?.flyTo({ center: lngLat, zoom: 16 });
      else this.map?.jumpTo({ center: lngLat, zoom: 16 });
      if (!silent) this.flash(`Précision : ±${Math.round(coords.accuracy)} m`);
    } catch (e) {
      if (!silent) this.flash(`Localisation impossible : ${(e as Error).message}`, 6000);
    } finally {
      this.locating.set(false);
    }
  }

  ngOnDestroy(): void {
    clearTimeout(this.statusTimer);
    this.districtMarkers.forEach((m) => m.remove());
    this.parkMarkers.forEach((m) => m.remove());
    this.map?.remove();
  }
}

/** Palette douce : une couleur par petit quartier (stable d'une ouverture à l'autre). */
/** Queue de la comète : les COMET_TAIL_M derniers mètres de la marche, de l'arrière vers la tête. */
function cometTail(pts: readonly { lat: number; lon: number }[]): Feature<LineString> | null {
  if (pts.length < 2) return null;
  const line: [number, number][] = [[pts.at(-1)!.lon, pts.at(-1)!.lat]];
  let acc = 0;
  for (let k = pts.length - 2; k >= 0 && acc < COMET_TAIL_M; k--) {
    const a = pts[k + 1], b = pts[k];
    acc += Math.hypot((a.lon - b.lon) * 80_500, (a.lat - b.lat) * 111_320);
    line.push([b.lon, b.lat]);
  }
  if (acc < 1) return null;
  return { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: line.reverse() } };
}

const LAST_POSITION_KEY = 'run-tolosa.last-position';

/** Dernière position connue (localStorage), pour ouvrir la carte au bon endroit. */
function loadLastPosition(): [number, number] | null {
  try {
    const v = JSON.parse(localStorage.getItem(LAST_POSITION_KEY) ?? 'null') as [number, number] | null;
    return Array.isArray(v) && v.length === 2 && v.every((x) => typeof x === 'number' && isFinite(x)) ? v : null;
  } catch {
    return null;
  }
}

function saveLastPosition(lngLat: [number, number]): void {
  try {
    localStorage.setItem(LAST_POSITION_KEY, JSON.stringify(lngLat));
  } catch {
    /* stockage indisponible : on repartira du centre de Toulouse */
  }
}

const FOCUS_KEY = 'run-tolosa.focus';

/** Marche pour laquelle le mode Focus est allumé (null : éteint). */
function loadFocusWalk(): string | null {
  try {
    return localStorage.getItem(FOCUS_KEY);
  } catch {
    return null;
  }
}

function saveFocusWalk(id: string | null): void {
  try {
    if (id) localStorage.setItem(FOCUS_KEY, id);
    else localStorage.removeItem(FOCUS_KEY);
  } catch {
    /* stockage indisponible : le mode tiendra jusqu'à la fermeture de l'appli */
  }
}

/** Au plus ce nombre de points rattrapés d'un coup par le mode Focus (environ 15 min de marche). */
const FOCUS_CATCH_UP = 500;

/** Point dans un polygone (ou multipolygone), trous exclus. */
function inPolygon([x, y]: [number, number], g: Polygon | MultiPolygon): boolean {
  const inRing = (r: number[][]) => {
    let c = false;
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      const [xi, yi] = r[i], [xj, yj] = r[j];
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
    }
    return c;
  };
  const polys = g.type === 'Polygon' ? [g.coordinates] : g.coordinates;
  return polys.some((pl) => inRing(pl[0]) && !pl.slice(1).some(inRing));
}

/**
 * Épaisseur d'un trait selon le zoom (base = épaisseur au zoom 15). Avec `scaled`,
 * les tronçons dont l'id est dans la liste sont FILTER_SCALE fois plus épais ; avec `hidden`, effacés.
 */
function lineWidth(base: number, scaled?: readonly string[] | null, hidden?: readonly string[] | null) {
  const big = (v: number) => (scaled ? ['case', ['in', ['get', 'id'], ['literal', scaled]], v * FILTER_SCALE, v] : v);
  // `hidden` : tronçons effacés (épaisseur nulle).
  const w = (v: number) => (hidden?.length ? ['case', ['in', ['get', 'id'], ['literal', hidden]], 0, big(v)] : big(v));
  return ['interpolate', ['exponential', 1.6], ['zoom'], 12, w(base * 0.4), 15, w(base), 18, w(base * 2.6)] as never;
}

const DISTRICT_COLORS = ['#E57373', '#F06292', '#BA68C8', '#7986CB', '#4FC3F7', '#4DB6AC', '#AED581', '#FFD54F', '#FF8A65', '#A1887F'];

/** Ajoute une couleur à chaque quartier (propriété `color`, utilisée par la teinte). */
function withColors(fc: FeatureCollection<Polygon | MultiPolygon>): FeatureCollection<Polygon | MultiPolygon> {
  const color = (name: string) => {
    let h = 0;
    for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    return DISTRICT_COLORS[h % DISTRICT_COLORS.length];
  };
  return {
    ...fc,
    features: fc.features.map((f) => ({ ...f, properties: { ...f.properties, color: color(String(f.properties?.['name'] ?? '')) } })),
  };
}

/** Point d'ancrage du nom d'un parc : au-dessus de son contour (point le plus au nord, centré). */
function parkTop(f: ParkFeature): [number, number] {
  let maxLat = -Infinity, sumLon = 0, n = 0;
  for (const poly of f.geometry.coordinates) {
    for (const [lon, lat] of poly[0]) {
      sumLon += lon;
      n++;
      if (lat > maxLat) maxLat = lat;
    }
  }
  return [n ? sumLon / n : 0, maxLat];
}
