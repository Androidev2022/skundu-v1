// Metro transformer: turns .svg imports into React components, everything else
// goes through Expo's Babel transformer.
//
// Same as react-native-svg-transformer/expo, but finds Expo's transformer from
// inside the expo package. Since SDK 58, @expo/metro-config is no longer hoisted
// and expo's "exports" field blocks the deep path the library tries, so the
// library fails with "Cannot find module 'metro-react-native-babel-transformer'".
const path = require('path');
const { resolveConfig, transform } = require('@svgr/core');

const expoDir = path.dirname(require.resolve('expo/package.json'));
const upstreamTransformer = require(
    require.resolve('@expo/metro-config/babel-transformer', { paths: [expoDir] })
);

// Defaults copied from react-native-svg-transformer
const defaultSVGRConfig = {
    native: true,
    plugins: ['@svgr/plugin-svgo', '@svgr/plugin-jsx'],
    svgoConfig: {
        plugins: [
            {
                name: 'preset-default',
                params: {
                    overrides: {
                        inlineStyles: { onlyMatchedOnce: false },
                        removeViewBox: false,
                        removeUnknownsAndDefaults: false,
                        convertColors: false,
                    },
                },
            },
        ],
    },
};

module.exports.transform = async ({ src, filename, ...rest }) => {
    if (filename.endsWith('.svg')) {
        const config = await resolveConfig(path.dirname(filename));
        const svgrConfig = config ? { ...defaultSVGRConfig, ...config } : defaultSVGRConfig;
        return upstreamTransformer.transform({
            src: await transform(src, svgrConfig, { filePath: filename }),
            filename,
            ...rest,
        });
    }
    return upstreamTransformer.transform({ src, filename, ...rest });
};
