import BackgroundTasks
import ExpoModulesCore

// Apple documents these two selectors for a debugger. They are private, so this module must never reach an app that ships.
public class EvidenceTriggerModule: Module {
  public func definition() -> ModuleDefinition {
    Name("EvidenceTrigger")

    AsyncFunction("simulateLaunch") { (identifier: String) -> Bool in
      Self.send("_simulateLaunchForTaskWithIdentifier:", identifier)
    }

    AsyncFunction("simulateExpiration") { (identifier: String) -> Bool in
      Self.send("_simulateExpirationForTaskWithIdentifier:", identifier)
    }

    AsyncFunction("pendingRequests") { (promise: Promise) in
      BGTaskScheduler.shared.getPendingTaskRequests { requests in
        promise.resolve(requests.map { request in
          "\(request.identifier) not before \(request.earliestBeginDate?.ISO8601Format() ?? "now")"
        })
      }
    }
  }

  private static func send(_ name: String, _ identifier: String) -> Bool {
    let selector = NSSelectorFromString(name)

    guard BGTaskScheduler.shared.responds(to: selector) else {
      return false
    }

    BGTaskScheduler.shared.perform(selector, with: identifier)

    return true
  }
}
