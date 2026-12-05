import js from '@eslint/js';
import globals from 'globals';
import react from 'eslint-plugin-react';
import a11y from 'eslint-plugin-jsx-a11y';
export default [
  { ignores:['dist/**','node_modules/**','playwright-report/**','test-results/**'] },
  { files:['src/**/*.{js,jsx}','scripts/**/*.mjs','tests/**/*.mjs','e2e/**/*.js','*.config.js'],
    languageOptions:{ecmaVersion:'latest',sourceType:'module',parserOptions:{ecmaFeatures:{jsx:true}},globals:{...globals.browser,...globals.node}},
    plugins:{react,'jsx-a11y':a11y},
    rules:{...js.configs.recommended.rules,'no-unused-vars':'off','react/jsx-uses-vars':'error',
      'jsx-a11y/alt-text':'error','jsx-a11y/aria-props':'error','jsx-a11y/aria-proptypes':'error',
      'jsx-a11y/aria-unsupported-elements':'error','jsx-a11y/role-has-required-aria-props':'error',
      'jsx-a11y/role-supports-aria-props':'error','jsx-a11y/anchor-has-content':'error'} },
];
