// Capacitor runs this hook after a native sync.
const fs = require('node:fs');
const target = 'ios/App/App/Info.plist';
if (fs.existsSync(target) && process.env.CAPACITOR_PLATFORM_NAME !== 'android') {
  const plist = fs.readFileSync(target,'utf8');
  if (!plist.includes('<key>NSMotionUsageDescription</key>')) {
    if (!plist.includes('<dict>')) throw Error('Expected an XML Info.plist');
    fs.writeFileSync(target,plist.replace('<dict>',`<dict>
  <key>NSMotionUsageDescription</key>
  <string>Гироскоп поворачивает камеру при движении телефона во время матча.</string>`));
  }
}
