import {
  Primitive,
  __export,
  __toESM,
  require_jsx_runtime,
  require_react
} from "./chunk-43EGSGKT.js";

// node_modules/@radix-ui/react-label/dist/index.mjs
var dist_exports = {};
__export(dist_exports, {
  Label: () => Label,
  Root: () => Label
});
var React = __toESM(require_react(), 1);
var import_jsx_runtime = __toESM(require_jsx_runtime(), 1);
var __defProp = Object.defineProperty;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });
var Label = /* @__PURE__ */ React.forwardRef(
  /* @__PURE__ */ __name(function Label2(props, forwardedRef) {
    return /* @__PURE__ */ (0, import_jsx_runtime.jsx)(
      Primitive.label,
      {
        ...props,
        ref: forwardedRef,
        onMouseDown: (event) => {
          const target = event.target;
          if (target.closest("button, input, select, textarea")) return;
          props.onMouseDown?.(event);
          if (!event.defaultPrevented && event.detail > 1) event.preventDefault();
        }
      }
    );
  }, "Label")
);

export {
  dist_exports
};
