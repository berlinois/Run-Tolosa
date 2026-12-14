import { ChangeDetectionStrategy, Component } from '@angular/core';
import { ExportButton } from './export/export-button';
import { MapView } from './map/map';
import { WalksPage } from './walks/walks-page';
import { WalkControls } from './tracking/walk-controls';
import { TreasureAlbum } from './treasures/treasure-album';
import { TreasureLive } from './treasures/treasure-live';
import { RemovedPage } from './streets/removed-page';

@Component({
  selector: 'app-root',
  imports: [MapView, WalkControls, ExportButton, WalksPage, TreasureLive, TreasureAlbum, RemovedPage],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<app-map /><app-walk-controls /><app-treasure-live /><app-export-button /><app-walks-page /><app-treasure-album /><app-removed-page />`,
  styles: `:host { position: relative; display: block; height: 100dvh; }`,
})
export class App {}
