module.exports = {
  root: true,
  env: { browser: true, es2022: true },
  parserOptions: { ecmaVersion: 'latest', sourceType: 'module', ecmaFeatures: { jsx: true } },
  plugins: ['react', 'react-hooks'],
  settings: { react: { version: '18.3' } },
  rules: {
    'no-undef': 'error',            // catches variables lost in refactors, which the build does not
    'react/jsx-uses-vars': 'error',
    'react/jsx-uses-react': 'error',
    'react/jsx-no-undef': 'error',
    'react-hooks/rules-of-hooks': 'error',
    'no-unused-vars': ['warn', { varsIgnorePattern: '^_', args: 'none' }],
  },
};
