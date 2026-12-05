// The wardrobe theme. `astryx experimental theme editor` wrote this file once and never changes it again.
// The checked settings live in wardrobe.settings.json and the generated wardrobe.settings.ts;
// change them with `astryx experimental theme editor set wardrobe ...`. Add your own changes below: they win over the settings.
import {defineTheme} from '@astryxdesign/core/theme';
import {wardrobeSettings} from './wardrobe.settings';

export const wardrobeTheme = defineTheme({
  extends: wardrobeSettings,
  name: 'wardrobe',
});
