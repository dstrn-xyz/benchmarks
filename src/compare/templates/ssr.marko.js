// Compiled using marko@5.39.48 - DO NOT EDIT
import { t as _t } from "marko/src/runtime/html/index.js";
const _marko_componentType = "src/compare/templates/ssr.marko",
  _marko_template = _t(_marko_componentType);
export default _marko_template;
import { x as _marko_escapeXml } from "marko/src/runtime/html/helpers/escape-xml.js";
import _of_fallback from "marko/src/runtime/helpers/of-fallback.js";
import _initComponents from "marko/src/core-tags/components/init-components-tag.js";
import _marko_tag from "marko/src/runtime/helpers/render-tag.js";
import _awaitReorderer from "marko/src/core-tags/core/await/reorderer-renderer.js";
import _preferredScriptLocation from "marko/src/core-tags/components/preferred-script-location-tag.js";
import _marko_renderer from "marko/src/runtime/components/renderer.js";
const _marko_component = {};
_marko_template._ = _marko_renderer(function (input, out, _componentDef, _component, state, $global) {
  out.w("<!DOCTYPE html>");
  out.w("<html lang=en>");
  out.w("<head>");
  out.w("<meta charset=utf-8>");
  out.w("<title>");
  out.w(_marko_escapeXml(input.pageTitle));
  out.w("</title>");
  out.w("</head>");
  out.w("<body>");
  out.w("<header>");
  out.w("<h1>");
  out.w(_marko_escapeXml(input.pageTitle));
  out.w("</h1>");
  out.w("<p>");
  out.w(_marko_escapeXml(input.subtitle));
  out.w("</p>");
  out.w("</header>");
  out.w("<main>");
  out.w("<ul class=items>");
  {
    let _keyValue = 0;
    for (const item of _of_fallback(input.items)) {
      const _keyScope = `[${_keyValue++}]`;
      out.w("<li>");
      out.w("<span>");
      out.w("#");
      out.w(_marko_escapeXml(item.id));
      out.w(": ");
      out.w(_marko_escapeXml(item.name));
      out.w("</span>");
      out.w("<span class=price>");
      out.w("$");
      out.w(_marko_escapeXml(item.price));
      out.w("</span>");
      if (item.inStock) {
        out.w("<span class=\"stock in\">");
        out.w("in stock");
        out.w("</span>");
      } else {
        out.w("<span class=\"stock out\">");
        out.w("out of stock");
        out.w("</span>");
      }
      out.w("<div class=tags>");
      {
        let _keyValue2 = 0;
        for (const tag of _of_fallback(item.tags)) {
          const _keyScope2 = `[${_keyValue2++ + _keyScope}]`;
          out.w("<span class=tag>");
          out.w(_marko_escapeXml(tag));
          out.w("</span>");
        }
      }
      out.w("</div>");
      if (item.featured) {
        out.w("<span class=badge>");
        out.w("featured");
        out.w("</span>");
      }
      out.w("</li>");
    }
  }
  out.w("</ul>");
  out.w("</main>");
  out.w("<footer>");
  out.w("<p>");
  out.w("rendered 100 items");
  out.w("</p>");
  out.w("</footer>");
  _marko_tag(_initComponents, {}, out, _componentDef, "20");
  _marko_tag(_awaitReorderer, {}, out, _componentDef, "21");
  _marko_tag(_preferredScriptLocation, {}, out, _componentDef, "22");
  out.w("</body>");
  out.w("</html>");
}, {
  t: _marko_componentType,
  i: true,
  d: true
}, _marko_component);