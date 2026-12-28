import js from "@eslint/js";
import globals from "globals";
import tseslint from "typescript-eslint";
import { defineConfig } from "eslint/config";
import next from "@next/eslint-plugin-next";
import reactHooks from "eslint-plugin-react-hooks";

// Accessibility rules, ported from the jsx-a11y recommended set as selectors for
// ESLint's built-in no-restricted-syntax, so no plugin is needed. They check DOM
// elements written literally in JSX; spread props and custom components are not inspected.
// Not ported: role-supports-aria-props and autocomplete-valid (need the full ARIA and
// HTML token tables). aria-proptypes covers boolean attributes only.
const el = (names: string) => `JSXOpeningElement[name.name=/^(${names})$/]`;
const attr = (names: string) => `:has(JSXAttribute[name.name=/^(${names})$/])`;
const attrValue = (name: string, values: string) => `:has(JSXAttribute[name.name='${name}'][value.value=/^(${values})$/])`;
const a11y = (rule: string, selector: string, message: string) => ({ selector, message: `${message} (a11y/${rule})` });

const ANY = 'JSXOpeningElement[name.name=/^[a-z]/]';
const STATIC = 'div|span|b|i|u|s|small|sup|sub|header|section|pre';
const NONINTERACTIVE = 'address|article|aside|blockquote|br|caption|code|dd|details|dfn|dialog|dir|dl|dt|em|fieldset|figcaption|figure|footer|form|h[1-6]|hr|html|iframe|img|label|legend|li|main|mark|marquee|menu|meter|nav|ol|optgroup|output|p|progress|ruby|strong|table|tbody|tfoot|thead|time|ul';
const INTERACTIVE = 'button|datalist|input|option|select|summary|textarea';
const INTERACTIVE_ROLES = 'button|checkbox|columnheader|combobox|grid|gridcell|link|listbox|menu|menubar|menuitem|menuitemcheckbox|menuitemradio|option|radio|radiogroup|row|rowheader|scrollbar|searchbox|slider|spinbutton|switch|tab|tablist|textbox|tree|treegrid|treeitem';
const NONINTERACTIVE_ROLES = 'alert|alertdialog|application|article|banner|blockquote|caption|cell|complementary|contentinfo|definition|deletion|dialog|directory|document|feed|figure|form|group|heading|img|insertion|list|listitem|log|main|marquee|math|navigation|note|paragraph|region|rowgroup|search|status|table|tabpanel|term|time|timer|toolbar|tooltip';
const ROLES = `${INTERACTIVE_ROLES}|${NONINTERACTIVE_ROLES}|code|emphasis|generic|meter|none|presentation|progressbar|separator|strong|subscript|superscript`;
const ARIA_PROPS = 'activedescendant|atomic|autocomplete|braillelabel|brailleroledescription|busy|checked|colcount|colindex|colspan|controls|current|describedby|description|details|disabled|dropeffect|errormessage|expanded|flowto|grabbed|haspopup|hidden|invalid|keyshortcuts|label|labelledby|level|live|modal|multiline|multiselectable|orientation|owns|placeholder|posinset|pressed|readonly|relevant|required|roledescription|rowcount|rowindex|rowspan|selected|setsize|sort|valuemax|valuemin|valuenow|valuetext';

const HANDLERS = 'onClick|onMouseDown|onMouseUp|onKeyPress|onKeyDown|onKeyUp';
const KEY_HANDLERS = 'onKeyPress|onKeyDown|onKeyUp';
// An <a> or <area> without an href behaves like a static element.
const noHrefLink = `${el('a|area')}:not(${attr('href')})`;
// Elements hidden from assistive technology, or explicitly presentational.
const notHidden = `:not(${attrValue('aria-hidden', 'true')}):not(:has(JSXAttribute[name.name='aria-hidden'][value=null])):not(${attrValue('role', 'presentation|none')})`;

const a11yRules = [
  a11y('alt-text', `${el('img|area')}:not(${attr('alt')})`, 'Images need an alt attribute.'),
  a11y('alt-text', `${el('input')}${attrValue('type', 'image')}:not(${attr('alt|aria-label|aria-labelledby')})`, 'Image inputs need alternative text.'),
  a11y('alt-text', `${el('object')}:not(${attr('title|aria-label|aria-labelledby')})`, 'Objects need alternative text.'),
  a11y('img-redundant-alt', `${el('img')}:has(JSXAttribute[name.name='alt'][value.value=/\\b(image|photo|picture)\\b/i])`, 'Do not say "image", "photo" or "picture" in alt text.'),
  a11y('anchor-has-content', `JSXElement[openingElement.name.name='a'][children.length=0]:not(:has(JSXOpeningElement > JSXAttribute[name.name=/^(aria-label|title|dangerouslySetInnerHTML|children)$/]))`, 'Links need content.'),
  a11y('anchor-is-valid', `${el('a')}:not(${attr('href')})`, 'Links need an href. Use a button for actions.'),
  a11y('anchor-is-valid', `${el('a')}:has(JSXAttribute[name.name='href'][value.value=/^(#|javascript:.*)?$/])`, 'Links need a real href. Use a button for actions.'),
  a11y('heading-has-content', `JSXElement[openingElement.name.name=/^h[1-6]$/][children.length=0]:not(:has(JSXOpeningElement > JSXAttribute[name.name=/^(aria-label|dangerouslySetInnerHTML|children)$/]))`, 'Headings need content.'),
  a11y('html-has-lang', `${el('html')}:not(${attr('lang')})`, '<html> needs a lang attribute.'),
  a11y('iframe-has-title', `${el('iframe')}:not(${attr('title')})`, 'Iframes need a title.'),
  a11y('media-has-caption', `JSXElement[openingElement.name.name=/^(audio|video)$/]:not(:has(JSXOpeningElement[name.name='track']${attrValue('kind', 'captions')})):not(:has(JSXOpeningElement > JSXAttribute[name.name='muted']))`, 'Audio and video need a captions track.'),
  a11y('label-has-associated-control', `JSXElement[openingElement.name.name='label']:not(:has(JSXOpeningElement > JSXAttribute[name.name='htmlFor'])):not(:has(JSXOpeningElement[name.name=/^(input|select|textarea|meter|output|progress)$/]))`, 'Associate the label with a control using htmlFor or by nesting the control.'),

  a11y('aria-props', `JSXAttribute[name.name=/^aria-/]:not([name.name=/^aria-(${ARIA_PROPS})$/])`, 'Unknown ARIA attribute.'),
  a11y('aria-proptypes', `JSXAttribute[name.name=/^aria-(atomic|busy|disabled|expanded|hidden|modal|multiline|multiselectable|readonly|required|selected)$/][value.type='Literal']:not([value.value=/^(true|false)$/])`, 'This ARIA attribute must be "true" or "false".'),
  a11y('aria-role', `${ANY} > JSXAttribute[name.name='role'][value.type='Literal']:not([value.value=/^(${ROLES}|doc-[a-z]+)( (${ROLES}|doc-[a-z]+))*$/])`, 'Unknown ARIA role.'),
  a11y('aria-unsupported-elements', `${el('base|col|colgroup|head|html|link|meta|noembed|noscript|param|script|source|style|title|track')}${attr('role|aria-.+')}`, 'This element does not support ARIA roles or attributes.'),
  a11y('aria-activedescendant-has-tabindex', `${el(`${STATIC}|${NONINTERACTIVE}`)}${attr('aria-activedescendant')}:not(${attr('tabIndex')})`, 'Elements with aria-activedescendant must be focusable.'),
  a11y('role-has-required-aria-props', `${ANY}${attrValue('role', 'checkbox|switch|radio|menuitemcheckbox|menuitemradio')}:not(${attr('aria-checked')}):not(${attrValue('type', 'checkbox|radio')})`, 'This role requires aria-checked.'),
  a11y('role-has-required-aria-props', `${ANY}${attrValue('role', 'combobox')}:not(${el('input|select')}):not(:matches(${attr('aria-controls')}${attr('aria-expanded')}))`, 'This role requires aria-controls and aria-expanded.'),
  a11y('role-has-required-aria-props', `${ANY}${attrValue('role', 'heading')}:not(${attr('aria-level')})`, 'This role requires aria-level.'),
  a11y('role-has-required-aria-props', `${ANY}${attrValue('role', 'option')}:not(${el('option')}):not(${attr('aria-selected')})`, 'This role requires aria-selected.'),
  a11y('role-has-required-aria-props', `${ANY}${attrValue('role', 'meter|slider')}:not(${el('input|meter')}):not(${attr('aria-valuenow')})`, 'This role requires aria-valuenow.'),
  a11y('role-has-required-aria-props', `${ANY}${attrValue('role', 'scrollbar')}:not(:matches(${attr('aria-controls')}${attr('aria-valuenow')}))`, 'This role requires aria-controls and aria-valuenow.'),

  a11y('click-events-have-key-events', `:matches(${el(`${STATIC}|${NONINTERACTIVE}`)}, ${noHrefLink})${attr('onClick')}${notHidden}:not(${attr(KEY_HANDLERS)})`, 'Pair onClick with a keyboard handler, or use a button.'),
  a11y('mouse-events-have-key-events', `${ANY}${attr('onMouseOver')}:not(${attr('onFocus')})`, 'Pair onMouseOver with onFocus.'),
  a11y('mouse-events-have-key-events', `${ANY}${attr('onMouseOut')}:not(${attr('onBlur')})`, 'Pair onMouseOut with onBlur.'),
  a11y('no-static-element-interactions', `:matches(${el(STATIC)}, ${noHrefLink})${attr(HANDLERS)}${notHidden}:not(${attr('role')})`, 'Static elements with handlers need a role, or use a native control.'),
  a11y('no-noninteractive-element-interactions', `${el(NONINTERACTIVE.replace('|label', ''))}${attr(`${HANDLERS}|onError|onLoad`)}${notHidden}:not(${attrValue('role', INTERACTIVE_ROLES)}):not(${el('img|iframe')}:not(${attr(HANDLERS)}))`, 'Do not attach handlers to non-interactive elements.'),
  a11y('interactive-supports-focus', `${el(STATIC)}${attr(HANDLERS)}${attrValue('role', INTERACTIVE_ROLES)}${notHidden}:not(${attr('tabIndex')})`, 'Elements with an interactive role and handlers must be focusable.'),
  a11y('no-noninteractive-tabindex', `${el(`${STATIC}|${NONINTERACTIVE}`)}${attr('tabIndex')}:not(${attrValue('role', `${INTERACTIVE_ROLES}|tabpanel`)}):not(:has(JSXAttribute[name.name='tabIndex'] UnaryExpression[operator='-'])):not(${attrValue('tabIndex', '-1')})`, 'Do not make non-interactive elements focusable.'),
  a11y('no-interactive-element-to-noninteractive-role', `:matches(${el(INTERACTIVE)}, ${el('a|area')}${attr('href')})${attrValue('role', `${NONINTERACTIVE_ROLES}|none|presentation`)}`, 'Do not give an interactive element a non-interactive role.'),
  a11y('no-noninteractive-element-to-interactive-role', `${el(NONINTERACTIVE.replace('|li', '').replace('|ol', '').replace('|table', '').replace('|ul', ''))}${attrValue('role', INTERACTIVE_ROLES)}`, 'Do not give a non-interactive element an interactive role.'),
  a11y('no-noninteractive-element-to-interactive-role', `${el('ul|ol')}${attrValue('role', INTERACTIVE_ROLES)}:not(${attrValue('role', 'listbox|menu|menubar|radiogroup|tablist|tree|treegrid')})`, 'This role is not allowed on a list.'),
  a11y('no-noninteractive-element-to-interactive-role', `${el('li')}${attrValue('role', INTERACTIVE_ROLES)}:not(${attrValue('role', 'menuitem|menuitemcheckbox|menuitemradio|option|row|tab|treeitem')})`, 'This role is not allowed on a list item.'),
  a11y('no-noninteractive-element-to-interactive-role', `${el('table')}${attrValue('role', INTERACTIVE_ROLES)}:not(${attrValue('role', 'grid')})`, 'This role is not allowed on a table.'),
  ...[
    ['article', 'article'], ['aside', 'complementary'], ['button', 'button'], ['dialog', 'dialog'], ['form', 'form'],
    ['h[1-6]', 'heading'], ['img', 'img'], ['li', 'listitem'], ['main', 'main'], ['ol|ul', 'list'],
    ['table', 'table'], ['textarea', 'textbox'], ['select', 'combobox|listbox'],
  ].map(([name, role]) => a11y('no-redundant-roles', `${el(name)}${attrValue('role', role)}`, 'This role repeats the element\'s implicit role.')),

  a11y('no-access-key', `${ANY} > JSXAttribute[name.name='accessKey']`, 'Do not use accessKey.'),
  a11y('no-autofocus', `JSXAttribute[name.name='autoFocus']`, 'Do not use autoFocus.'),
  a11y('no-distracting-elements', el('blink|marquee'), 'Do not use distracting elements.'),
  a11y('scope', `${ANY}:not(${el('th')}) > JSXAttribute[name.name='scope']`, 'scope is only valid on <th>.'),
  a11y('tabindex-no-positive', `JSXAttribute[name.name='tabIndex']:matches([value.value=/^[1-9]/], [value.expression.value>0])`, 'Do not use a positive tabIndex.'),
];

export default defineConfig([
  { 
    files: ["src/**/*.{js,mjs,cjs,ts,mts,cts}"], 
    plugins: { js }, 
    extends: ["js/recommended"], 
    languageOptions: { globals: globals.browser },
  },
  tseslint.configs.recommended,
  // Registered without `files` so Next's build-time detection (which resolves
  // the config for eslint.config.mts itself) sees the plugin.
  { plugins: { "@next/next": next } },
  {
    files: ["src/**/*.{js,jsx,ts,tsx}"],
    rules: {
      ...next.configs["core-web-vitals"].rules,
      "@next/next/no-html-link-for-pages": "off"
    }
  },
  {
    files: ["src/**/*.{js,jsx,ts,tsx}"],
    extends: [reactHooks.configs.flat.recommended],
    rules: {
      // Advisory only: loading localStorage and IPC data in effects is an established pattern here.
      "react-hooks/set-state-in-effect": "warn",
      "no-restricted-syntax": ["error", ...a11yRules]
    }
  },
  {
    ignores: [
      "dist/**",
      "**/.next/**",
      "**/*.d.ts",
      "out/**"
    ]
  }
]);
