const fs = require('fs');
const path = require('path');
const { withAndroidManifest, withDangerousMod } = require('@expo/config-plugins');

const name = '.ProcessTextActivity';

function withProcessText(config) {
  config = withAndroidManifest(config, c => {
    const app = c.modResults.manifest.application[0];
    app.activity = (app.activity || []).filter(a => a.$['android:name'] !== name);
    app.activity.push({
      $: {
        'android:name': name, 'android:label': 'Translate with WordTap',
        'android:exported': 'true', 'android:theme': '@android:style/Theme.NoDisplay',
        'android:noHistory': 'true', 'android:excludeFromRecents': 'true'
      },
      'intent-filter': ['android.intent.action.PROCESS_TEXT', 'android.intent.action.SEND'].map(action => ({
        action: [{ $: { 'android:name': action } }],
        category: [{ $: { 'android:name': 'android.intent.category.DEFAULT' } }],
        data: [{ $: { 'android:mimeType': 'text/plain' } }]
      }))
    });
    return c;
  });
  return withDangerousMod(config, ['android', async c => {
    const pkg = c.android.package;
    const dest = path.join(c.modRequest.platformProjectRoot, 'app/src/main/java', ...pkg.split('.'));
    fs.mkdirSync(dest, { recursive: true });
    const template = fs.readFileSync(path.join(__dirname, 'ProcessTextActivity.kt'), 'utf8');
    fs.writeFileSync(path.join(dest, 'ProcessTextActivity.kt'), template.replace('__PACKAGE__', pkg));
    return c;
  }]);
}
module.exports = withProcessText;
