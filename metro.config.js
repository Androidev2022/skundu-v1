const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

// SVG support (see metro.svg-transformer.js for why this isn't
// react-native-svg-transformer/expo directly)
config.transformer.babelTransformerPath = require.resolve('./metro.svg-transformer');
config.resolver.assetExts = config.resolver.assetExts.filter(ext => ext !== 'svg');
config.resolver.sourceExts = [...config.resolver.sourceExts, 'svg'];

module.exports = config;