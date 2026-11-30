import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { describe, it } from 'node:test'

// TorqLens 1.0.1 (4): first TorqLens build on Codemagic with Xcode 27.2 / the
// iOS 27 SDK. These checks keep the release settings that NutriScan needed for
// the same toolchain (UIScene, static pods, 15.0 target) and the privacy manifest.

const pbx = readFileSync('ios/App/App.xcodeproj/project.pbxproj', 'utf8')
const plist = readFileSync('ios/App/App/Info.plist', 'utf8')
const appDelegate = readFileSync('ios/App/App/AppDelegate.swift', 'utf8')
const podfile = readFileSync('ios/App/Podfile', 'utf8')
const yaml = readFileSync('codemagic.yaml', 'utf8')
const pkg = JSON.parse(readFileSync('package.json', 'utf8'))

function phase(name: string): string {
  return pbx.slice(pbx.indexOf(`/* Begin ${name} section */`), pbx.indexOf(`/* End ${name} section */`))
}

function inPhase(file: string, phaseName: string, kind: string): void {
  const esc = file.replace('.', '\\.')
  const ref = pbx.match(new RegExp(`(\\w{24}) /\\* ${esc} \\*/ = \\{isa = PBXFileReference;`))
  assert.ok(ref, `${file} has a PBXFileReference`)
  const bf = pbx.match(new RegExp(`(\\w{24}) /\\* ${esc} in ${kind} \\*/ = \\{isa = PBXBuildFile; fileRef = ${ref![1]}`))
  assert.ok(bf, `${file} has a PBXBuildFile`)
  assert.ok(phase(phaseName).includes(`${bf![1]} /* ${file} in ${kind} */`), `${file} is in ${phaseName}`)
}

describe('versions', () => {
  it('is 1.0.1 (4) in the Xcode project and package.json', () => {
    assert.equal((pbx.match(/MARKETING_VERSION = 1\.0\.1;/g) || []).length, 2)
    assert.doesNotMatch(pbx, /MARKETING_VERSION = (?!1\.0\.1;)[^;]+;/)
    assert.equal((pbx.match(/CURRENT_PROJECT_VERSION = 4;/g) || []).length, 2)
    assert.doesNotMatch(pbx, /CURRENT_PROJECT_VERSION = (?!4;)\d+;/)
    assert.equal(pkg.version, '1.0.1')
    assert.match(plist, /<key>CFBundleShortVersionString<\/key>\s*<string>\$\(MARKETING_VERSION\)<\/string>/)
    assert.match(plist, /<key>CFBundleVersion<\/key>\s*<string>\$\(CURRENT_PROJECT_VERSION\)<\/string>/)
  })

  it('codemagic keeps the same marketing version and never goes below build 4', () => {
    assert.match(yaml, /MARKETING_VERSION: "1\.0\.1"/)
    assert.match(yaml, /MIN_BUILD_NUMBER: 4\b/)
    assert.match(yaml, /BUNDLE_ID: com\.torqbusinesssolutions\.torqlens/)
    assert.match(yaml, /APP_STORE_APPLE_ID: 6783552470/)
  })
})

describe('privacy manifest', () => {
  const path = 'ios/App/App/PrivacyInfo.xcprivacy'
  it('exists and is bundled with the App target', () => {
    assert.ok(existsSync(path))
    inPhase('PrivacyInfo.xcprivacy', 'PBXResourcesBuildPhase', 'Resources')
  })
  it('declares no tracking, photos for app functionality, UserDefaults CA92.1 and FileTimestamp C617.1', () => {
    const m = readFileSync(path, 'utf8')
    assert.match(m, /<key>NSPrivacyTracking<\/key>\s*<false\/>/)
    assert.match(m, /<key>NSPrivacyTrackingDomains<\/key>\s*<array\/>/)
    assert.match(m, /NSPrivacyCollectedDataTypePhotosorVideos/)
    assert.match(m, /<key>NSPrivacyCollectedDataTypeLinked<\/key>\s*<false\/>/)
    assert.match(m, /<key>NSPrivacyCollectedDataTypeTracking<\/key>\s*<false\/>/)
    assert.match(m, /NSPrivacyCollectedDataTypePurposeAppFunctionality/)
    assert.match(m, /NSPrivacyAccessedAPICategoryUserDefaults[\s\S]*CA92\.1/)
    assert.match(m, /NSPrivacyAccessedAPICategoryFileTimestamp<\/string>\s*<key>NSPrivacyAccessedAPITypeReasons<\/key>\s*<array>\s*<string>C617\.1<\/string>/)
  })
})

describe('iOS 27 SDK launch requirements (same as NutriScan build 10)', () => {
  it('declares a scene manifest that names SceneDelegate and Main.storyboard', () => {
    assert.ok(plist.includes('<key>UIApplicationSceneManifest</key>'))
    assert.match(plist, /<key>UIApplicationSupportsMultipleScenes<\/key>\s*<false\/>/)
    assert.match(plist, /<key>UISceneDelegateClassName<\/key>\s*<string>\$\(PRODUCT_MODULE_NAME\)\.SceneDelegate<\/string>/)
    assert.match(plist, /<key>UISceneStoryboardFile<\/key>\s*<string>Main<\/string>/)
    assert.ok(!plist.includes('<key>UIMainStoryboardFile</key>'))
  })
  it('has a SceneDelegate compiled into the App target that forwards URLs and activities', () => {
    const scene = readFileSync('ios/App/App/SceneDelegate.swift', 'utf8')
    assert.match(scene, /class SceneDelegate: UIResponder, UIWindowSceneDelegate/)
    assert.ok(scene.includes('ApplicationDelegateProxy.shared.application(UIApplication.shared, open:'))
    assert.ok(scene.includes('continue userActivity: NSUserActivity'))
    inPhase('SceneDelegate.swift', 'PBXSourcesBuildPhase', 'Sources')
    assert.ok(appDelegate.includes('config.delegateClass = SceneDelegate.self'))
  })
  it('targets iOS 15.0 everywhere and links pods statically without pod signing', () => {
    assert.equal((pbx.match(/IPHONEOS_DEPLOYMENT_TARGET = 15\.0;/g) || []).length, 4)
    assert.doesNotMatch(pbx, /IPHONEOS_DEPLOYMENT_TARGET = (?!15\.0;)/)
    assert.match(podfile, /platform :ios, '15\.0'/)
    assert.match(podfile, /use_frameworks! :linkage => :static/)
    assert.match(podfile, /CODE_SIGNING_ALLOWED'\] = 'NO'/)
    assert.match(podfile, /pod 'CapacitorCommunityInAppReview'/)
  })
})

describe('codemagic.yaml safety', () => {
  it('is manual-start, upload-only, and uses the shared signing names', () => {
    assert.doesNotMatch(yaml, /^\s*triggering:/m)
    assert.match(yaml, /submit_to_testflight: false/)
    assert.match(yaml, /submit_to_app_store: false/)
    assert.match(yaml, /app_store_connect: codemagic_renomargin/)
    assert.match(yaml, /- code-signing/)
    assert.match(yaml, /xcode: 27\.2/)
    assert.ok(yaml.includes('env -u CERTIFICATE_PRIVATE_KEY'))
    const artifacts = yaml.slice(yaml.indexOf('    artifacts:'), yaml.indexOf('    publishing:'))
    assert.ok(!artifacts.includes('xcodebuild_logs'))
  })
  it('runs tests, typecheck and lint before building', () => {
    const i = (s: string) => yaml.indexOf(s)
    assert.ok(i('script: npm test') > 0 && i('script: npm test') < i('npm run cap:sync'))
    assert.ok(i('npm run typecheck') < i('npm run cap:sync'))
    assert.ok(i('npm run lint') < i('npm run cap:sync'))
  })
})

describe('scripts/mac-setup.sh', () => {
  it('reads the committed version and build instead of forcing one', () => {
    const sh = readFileSync('scripts/mac-setup.sh', 'utf8')
    assert.doesNotMatch(sh, /CURRENT_PROJECT_VERSION = \d+;\/g/)
    assert.doesNotMatch(sh, /sed[^\n]*CURRENT_PROJECT_VERSION/)
    assert.doesNotMatch(sh, /build 3/)
    assert.match(sh, /BUILD=\$\(grep -m1 'CURRENT_PROJECT_VERSION = '/)
    assert.match(sh, /VERSION=\$\(grep -m1 'MARKETING_VERSION = '/)
  })
})
