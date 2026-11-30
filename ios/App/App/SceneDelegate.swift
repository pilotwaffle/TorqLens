import UIKit
import Capacitor

// iOS 27 SDK: apps that do not adopt the UIScene life cycle fail to launch
// (UIKit asserts in _UIApplicationEvaluateRuntimeIssueForNoSceneLifecycleAdoption).
// NutriScan builds 8 and 9 (Xcode 27.2) crashed on launch for exactly this
// reason; TorqLens 1.0.1 (4) is the first TorqLens build on the iOS 27 SDK.
// Apple TN3187 / "Transitioning to the UIKit scene-based life cycle".
//
// Info.plist UIApplicationSceneManifest names this class and Main.storyboard,
// so UIKit creates the window and the storyboard's CAPBridgeViewController and
// assigns the window to `window` below. Capacitor 6 has no SceneDelegateProxy,
// so URL opens and user activities are forwarded to ApplicationDelegateProxy,
// which is what AppDelegate did before scenes took those callbacks over.
class SceneDelegate: UIResponder, UIWindowSceneDelegate {

    var window: UIWindow?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions) {
        guard scene is UIWindowScene else { return }
        // Cold launch via URL or user activity: hand them to Capacitor too.
        if !connectionOptions.urlContexts.isEmpty {
            self.scene(scene, openURLContexts: connectionOptions.urlContexts)
        }
        for activity in connectionOptions.userActivities {
            self.scene(scene, continue: activity)
        }
    }

    func scene(_ scene: UIScene, openURLContexts URLContexts: Set<UIOpenURLContext>) {
        for context in URLContexts {
            var options: [UIApplication.OpenURLOptionsKey: Any] = [:]
            if let source = context.options.sourceApplication {
                options[.sourceApplication] = source
            }
            if let annotation = context.options.annotation {
                options[.annotation] = annotation
            }
            options[.openInPlace] = context.options.openInPlace
            _ = ApplicationDelegateProxy.shared.application(UIApplication.shared, open: context.url, options: options)
        }
    }

    func scene(_ scene: UIScene, continue userActivity: NSUserActivity) {
        _ = ApplicationDelegateProxy.shared.application(UIApplication.shared, continue: userActivity, restorationHandler: { _ in })
    }
}
