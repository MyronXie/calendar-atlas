import globals from 'globals';

export default [
 {
  files: ['app.js', 'ui/**/*.js', 'lib/**/*.js'],
  languageOptions: {
   ecmaVersion: 2022,
   sourceType: 'module',
   globals: {...globals.browser, L: 'readonly'},
  },
  rules: {
   'no-undef': 'error',
   'no-unused-vars': ['error', {args: 'none', vars: 'all'}],
  },
 },
];
