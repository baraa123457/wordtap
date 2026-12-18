const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const project = fs.readFileSync('ios/WordTap.xcodeproj/project.pbxproj', 'utf8');
assert.doesNotMatch(project, /WordTapShareExtension|tech\.wordtap\.mobile\.ShareExtension/);
assert.match(project, /tech\.wordtap\.mobile\.freetest/);
const info = fs.readFileSync('ios/WordTap/Info.plist', 'utf8');
assert.doesNotMatch(info, /group\.tech\.wordtap\.mobile/);
assert.match(info, /<string>wordtap<\/string>/);
for (const name of fs.readdirSync('ios/WordTap')) {
  if (name.endsWith('.entitlements')) {
    assert.doesNotMatch(fs.readFileSync(path.join('ios/WordTap', name), 'utf8'), /com\.apple\.security\.application-groups/);
  }
}
assert.ok(!fs.existsSync('ios/WordTapShareExtension'));
console.log('Free iPhone native target and deep link verified.');
