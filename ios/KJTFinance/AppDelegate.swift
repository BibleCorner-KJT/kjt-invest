// SPDX-FileCopyrightText: 2026 The KJT team, Knowing Jesus Today
// SPDX-License-Identifier: GPL-2.0-or-later
import UIKit

/// KJT Finance (Knowing Jesus Today) for iPhone and iPad: shows the app's screens (src/www, the same as Android and Linux)
/// and gives them a few native abilities. No analytics, no accounts, no other network use.
@main
class AppDelegate: UIResponder, UIApplicationDelegate {
    func application(_ application: UIApplication, configurationForConnecting session: UISceneSession, options: UIScene.ConnectionOptions) -> UISceneConfiguration {
        let c = UISceneConfiguration(name: "Main", sessionRole: session.role)
        c.delegateClass = SceneDelegate.self
        return c
    }
    func applicationWillTerminate(_ application: UIApplication) {
        guard Store.mac else { return }
        for case let s as SceneDelegate in application.connectedScenes.map(\.delegate) { s.main?.saveBeforeQuit() }
    }
}

class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?
    fileprivate var main: MainViewController? { window?.rootViewController as? MainViewController }

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options: UIScene.ConnectionOptions) {
        guard let ws = scene as? UIWindowScene else { return }
        let w = UIWindow(windowScene: ws), m = MainViewController()
        w.rootViewController = m
        window = w
        #if targetEnvironment(macCatalyst)
        ws.title = "KJT Finance"
        ws.sizeRestrictions?.minimumSize = CGSize(width: 380, height: 520)
        #endif
        w.makeKeyAndVisible()
        if options.shortcutItem != nil { m.quickAddWhenReady() }
    }
    /* long-press the app icon: "Add transaction" */
    func windowScene(_ ws: UIWindowScene, performActionFor item: UIApplicationShortcutItem, completionHandler done: @escaping (Bool) -> Void) {
        main?.quickAddWhenReady()
        done(true)
    }
    func sceneWillResignActive(_ scene: UIScene) { main?.cover(true) }
    func sceneDidBecomeActive(_ scene: UIScene) { main?.cover(false) }
    /* Mac: closing the window closes the app, once the last change is written (as on Linux) */
    func sceneDidDisconnect(_ scene: UIScene) {
        guard Store.mac else { return }
        main?.saveBeforeQuit()
        exit(0)
    }
    func sceneDidEnterBackground(_ scene: UIScene) { main?.saveInBackground() }
}
