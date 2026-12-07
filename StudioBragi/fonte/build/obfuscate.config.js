module.exports = {
  compact: true,
  identifierNamesGenerator: 'hexadecimal',
  stringArray: true,
  stringArrayEncoding: ['base64'],
  stringArrayThreshold: 0.8,
  splitStrings: true,
  transformObjectKeys: true,
  unicodeEscapeSequence: false,
  controlFlowFlattening: true,
  controlFlowFlatteningThreshold: 0.3,
  deadCodeInjection: false,
  selfDefending: true,
  disableConsoleOutput: true,
  debugProtection: false,
  domainLock: ['.studiobragi.com.br']
};
