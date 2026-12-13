import AppKit
import Security

let app = NSApplication.shared
app.setActivationPolicy(.regular)
let dialog = NSAlert()
dialog.messageText = "Moreganize — Connect Composio"
dialog.informativeText = "Paste the new project API key from Composio → Platform → your project → Settings → API Keys. We will check it with Composio before updating your Mac’s Keychain."
let box = NSSecureTextField(frame: NSRect(x:0, y:0, width:350, height:28))
box.placeholderString = "Composio project API key"
box.cell?.usesSingleLineMode = true
dialog.accessoryView = box
dialog.addButton(withTitle:"Verify and Save")
dialog.addButton(withTitle:"Cancel").keyEquivalent = "\u{1b}"
let menu = NSMenu()
let edit = menu.addItem(withTitle:"Edit", action:nil, keyEquivalent:"")
let submenu = NSMenu(title:"Edit")
submenu.addItem(withTitle:"Paste", action:#selector(NSText.paste(_:)), keyEquivalent:"v")
submenu.addItem(withTitle:"Select All",action:#selector(NSText.selectAll(_:)),keyEquivalent:"a")
edit.submenu = submenu
app.mainMenu = menu
dialog.window.title = "Moreganize — Composio"
dialog.window.initialFirstResponder = box
dialog.window.level = .floating
dialog.window.collectionBehavior = [.moveToActiveSpace, .fullScreenAuxiliary]
app.activate(ignoringOtherApps:true)
DispatchQueue.main.async {
    dialog.window.makeKeyAndOrderFront(nil)
    dialog.window.makeFirstResponder(box)
    if dialog.window.isVisible {print("Prompt visible"); fflush(stdout)}
}
dialog.window.hidesOnDeactivate = false
final class NoRedirect: NSObject, URLSessionTaskDelegate {
    func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse, newRequest request: URLRequest, completionHandler: @escaping (URLRequest?) -> Void) { completionHandler(nil) }
}
let session = URLSession(configuration: .ephemeral, delegate: NoRedirect(), delegateQueue: nil)
while dialog.runModal() == .alertFirstButtonReturn {
    let key = box.stringValue.trimmingCharacters(in:.whitespacesAndNewlines)
    box.stringValue = ""
    if key.isEmpty || key.contains(where: {$0.isWhitespace}) {
        dialog.informativeText = "Enter one project API key without spaces. Nothing changed."
        continue
    }
    var request = URLRequest(url:URL(string:"https://backend.composio.dev/api/v3.1/connected_accounts?limit=100")!,timeoutInterval:15)
    request.setValue(key,forHTTPHeaderField:"x-api-key")
    Task { @MainActor in
        defer { app.stop(nil); app.postEvent(NSEvent.otherEvent(with:.applicationDefined,location:.zero,modifierFlags:[],timestamp:0,windowNumber:0,context:nil,subtype:0,data1:0,data2:0)!, atStart:true) }
        do {
            let (body,response) = try await session.data(for:request)
            guard let http=response as? HTTPURLResponse, http.statusCode == 200 else {
                let code=(response as? HTTPURLResponse)?.statusCode ?? 0
                dialog.informativeText="Composio refused the key (\(code)). Check that it is a project API key with Connected accounts → Read. Nothing changed."
                print("Verification refused: \(code)"); fflush(stdout); return
            }
            let data=try JSONSerialization.jsonObject(with:body) as? [String:Any]
            guard let items=data?["items"] as? [[String:Any]] else {
                dialog.informativeText="Unexpected reply from Composio. Nothing changed.";return
            }
            let active=Set(items.filter{$0["status"] as? String == "ACTIVE"}.compactMap{($0["toolkit"] as? [String:Any])?["slug"] as? String})
            let missing=[("gmail","Gmail"),("google_classroom","Classroom")].filter{!active.contains($0.0)}.map{$0.1}
            let message=missing.isEmpty ? "Both connections are listed as active. Read access still needs verification." : "Next, connect these apps in Platform: " + missing.joined(separator:", ") + "."
            let query:[String:Any]=[kSecClass as String:kSecClassGenericPassword,kSecAttrService as String:"Moreganize Composio",kSecAttrAccount as String:"project"]
            let value=[kSecValueData as String:Data(key.utf8)]
            var status=SecItemUpdate(query as CFDictionary,value as CFDictionary)
            if status==errSecItemNotFound {status=SecItemAdd(query.merging(value){a,_ in a} as CFDictionary,nil)}
            guard status==errSecSuccess else {dialog.informativeText="Keychain could not save the verified key (\(status)).";return}
            print("Verified and saved. " + message);fflush(stdout)
            let done=NSAlert();done.messageText="Platform key verified and saved."; done.informativeText=message;done.runModal();exit(0)
        } catch {dialog.informativeText="Could not reach Composio. Check your network and try again. Nothing changed."}
    }
    app.run()
}
