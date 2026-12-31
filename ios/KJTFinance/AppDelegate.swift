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
}

class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?
    private var main: MainViewController? { window?.rootViewController as? MainViewController }

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options: UIScene.ConnectionOptions) {
        guard let ws = scene as? UIWindowScene else { return }
        let w = UIWindow(windowScene: ws), m = MainViewController()
        w.rootViewController = m
        window = w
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
    func sceneDidEnterBackground(_ scene: UIScene) { main?.saveInBackground() }
}
