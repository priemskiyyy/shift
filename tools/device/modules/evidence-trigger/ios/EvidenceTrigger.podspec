Pod::Spec.new do |s|
  s.name           = 'EvidenceTrigger'
  s.version        = '0.1.0'
  s.summary        = 'Fires the debug triggers of BGTaskScheduler from inside the evidence app'
  s.author         = 'priemskiyyy'
  s.homepage       = 'https://github.com/priemskiyyy/shift'
  s.license        = 'MIT'
  s.platforms      = { :ios => '16.4' }
  s.source         = { :path => '.' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.source_files = '**/*.swift'
end
