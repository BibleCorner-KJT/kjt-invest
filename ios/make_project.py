# SPDX-FileCopyrightText: 2026 The KJT team, Knowing Jesus Today
# SPDX-License-Identifier: GPL-2.0-or-later
"""Writes KJTFinance.xcodeproj. The version comes from src/www/app.js, so every app has the same number."""
import os, re
H = os.path.dirname(os.path.abspath(__file__)); js = open(H + '/../src/www/app.js', encoding='utf-8').read()
V = re.search(r"const APP_VERSION = '([\d.]+)'", js)[1]; mf = open(H + '/../android/AndroidManifest.xml', encoding='utf-8').read(); CODE = re.search(r'versionCode="(\d+)"', mf)[1]
n = [0]
def i(): n[0] += 1; return 'A17E%020X' % n[0]
SW = ['AppDelegate.swift', 'MainViewController.swift', 'Store.swift', 'Bio.swift']
RES = [('Assets.xcassets', 'folder.assetcatalog', 'Assets.xcassets', '<group>'), ('PrivacyInfo.xcprivacy', 'text.xml', 'PrivacyInfo.xcprivacy', '<group>'), ('www', 'folder', '../src/www', 'SOURCE_ROOT'), ('LICENSE', 'text', '../LICENSE', 'SOURCE_ROOT')]
refs = {k: (i(), i()) for k in SW + [r[0] for r in RES]}; info, app, grp, root, prod, tgt, proj, src, res, fw, cl1, cl2, c1, c2, c3, c4 = (i() for _ in range(16)); o = []
for s in SW: o += [f'{refs[s][0]} = {{isa = PBXFileReference; lastKnownFileType = sourcecode.swift; path = {s}; sourceTree = "<group>"; }};', f'{refs[s][1]} = {{isa = PBXBuildFile; fileRef = {refs[s][0]}; }};']
for k, t, p, tree in RES: o += [f'{refs[k][0]} = {{isa = PBXFileReference; lastKnownFileType = {t}; name = {k}; path = {p}; sourceTree = "{tree}"; }};', f'{refs[k][1]} = {{isa = PBXBuildFile; fileRef = {refs[k][0]}; }};']
o += [f'{info} = {{isa = PBXFileReference; lastKnownFileType = text.plist.xml; path = Info.plist; sourceTree = "<group>"; }};',
      f'{app} = {{isa = PBXFileReference; explicitFileType = wrapper.application; includeInIndex = 0; path = "KJT Finance.app"; sourceTree = BUILT_PRODUCTS_DIR; }};',
      f'{grp} = {{isa = PBXGroup; children = ({", ".join(r[0] for r in refs.values())}, {info}, ); path = KJTFinance; sourceTree = "<group>"; }};',
      f'{prod} = {{isa = PBXGroup; children = ({app}, ); name = Products; sourceTree = "<group>"; }};', f'{root} = {{isa = PBXGroup; children = ({grp}, {prod}, ); sourceTree = "<group>"; }};',
      f'{src} = {{isa = PBXSourcesBuildPhase; buildActionMask = 2147483647; files = ({", ".join(refs[s][1] for s in SW)}, ); runOnlyForDeploymentPostprocessing = 0; }};',
      f'{res} = {{isa = PBXResourcesBuildPhase; buildActionMask = 2147483647; files = ({", ".join(refs[r[0]][1] for r in RES)}, ); runOnlyForDeploymentPostprocessing = 0; }};',
      f'{fw} = {{isa = PBXFrameworksBuildPhase; buildActionMask = 2147483647; files = (); runOnlyForDeploymentPostprocessing = 0; }};',
      f'{tgt} = {{isa = PBXNativeTarget; buildConfigurationList = {cl2}; buildPhases = ({src}, {fw}, {res}, ); buildRules = (); dependencies = (); name = "KJT Finance"; productName = "KJT Finance"; productReference = {app}; productType = "com.apple.product-type.application"; }};',
      f'{proj} = {{isa = PBXProject; attributes = {{BuildIndependentTargetsInParallel = 1; LastUpgradeCheck = 1600; }}; buildConfigurationList = {cl1}; compatibilityVersion = "Xcode 14.0"; developmentRegion = en; hasScannedForEncodings = 0; knownRegions = (en, Base, ); mainGroup = {root}; productRefGroup = {prod}; projectDirPath = ""; projectRoot = ""; targets = ({tgt}, ); }};']
base = 'ALWAYS_SEARCH_USER_PATHS = NO; CLANG_ENABLE_MODULES = YES; IPHONEOS_DEPLOYMENT_TARGET = 15.0; SDKROOT = iphoneos; SWIFT_VERSION = 5.0; ENABLE_USER_SCRIPT_SANDBOXING = YES; '
tg = f'ASSETCATALOG_COMPILER_APPICON_NAME = AppIcon; CODE_SIGN_STYLE = Automatic; CURRENT_PROJECT_VERSION = {CODE}; GENERATE_INFOPLIST_FILE = NO; INFOPLIST_FILE = KJTFinance/Info.plist; LD_RUNPATH_SEARCH_PATHS = ("$(inherited)", "@executable_path/Frameworks", ); MARKETING_VERSION = {V}; PRODUCT_BUNDLE_IDENTIFIER = today.knowingjesus.invest; PRODUCT_NAME = "$(TARGET_NAME)"; TARGETED_DEVICE_FAMILY = "1,2,6"; SUPPORTS_MACCATALYST = YES; DERIVE_MACCATALYST_PRODUCT_BUNDLE_IDENTIFIER = NO; "CODE_SIGN_IDENTITY[sdk=macosx*]" = "-"; "ENABLE_HARDENED_RUNTIME[sdk=macosx*]" = YES; '
for a, b, nm, x in ((c1, c3, 'Debug', 'DEBUG_INFORMATION_FORMAT = dwarf; ONLY_ACTIVE_ARCH = YES; SWIFT_ACTIVE_COMPILATION_CONDITIONS = DEBUG; SWIFT_OPTIMIZATION_LEVEL = "-Onone"; '), (c2, c4, 'Release', 'DEBUG_INFORMATION_FORMAT = "dwarf-with-dsym"; SWIFT_COMPILATION_MODE = wholemodule; VALIDATE_PRODUCT = YES; ')):
    o += [f'{a} = {{isa = XCBuildConfiguration; buildSettings = {{{base}{x}}}; name = {nm}; }};', f'{b} = {{isa = XCBuildConfiguration; buildSettings = {{{tg}}}; name = {nm}; }};']
for l, a, b in ((cl1, c1, c2), (cl2, c3, c4)): o.append(f'{l} = {{isa = XCConfigurationList; buildConfigurations = ({a}, {b}, ); defaultConfigurationIsVisible = 0; defaultConfigurationName = Release; }};')
d = H + '/KJTFinance.xcodeproj'; os.makedirs(d, exist_ok=True)
open(d + '/project.pbxproj', 'w').write('// !$*UTF8*$!\n{\n\tarchiveVersion = 1;\n\tclasses = {};\n\tobjectVersion = 56;\n\tobjects = {\n\t\t' + '\n\t\t'.join(o) + f'\n\t}};\n\trootObject = {proj};\n}}\n')
print('KJT Finance', V, CODE)
