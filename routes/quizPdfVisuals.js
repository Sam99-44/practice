export function createQuizVisualRenderer(renderNoteMixedMath) {
    const escapeHtml = value => String(value ?? "").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&#39;");
    const renderNoteVisualTitle = value => renderNoteMixedMath(String(value ?? ""));
    function readNoteVisualAttributes(rawAttributes){
      const attributes = Object.create(null);

      String(rawAttributes || "").replace(
        /([A-Za-z][A-Za-z0-9_-]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s]+))/g,
        (whole, rawKey, doubleQuoted, singleQuoted, plainValue) => {
          const key = String(rawKey || "").toLowerCase();
          const value = String(
            doubleQuoted ?? singleQuoted ?? plainValue ?? ""
          ).trim();
          if (key) attributes[key] = value;
          return whole;
        }
      );

      return attributes;
    }

    function noteVisualError(message){
      return '<div class="noteVisualError">' +
        escapeHtml(message) +
        '</div>';
    }

    let noteVisualSvgSequence = 0;

    function selectedVisualContentType(){
      return "assessment";
    }

    function isFormalAssessmentVisual(){
      return true;
    }

    function useMinimalAssessmentVisualTheme(attributes){
      if (isFormalAssessmentVisual()) return true;
      const explicitTheme = String(attributes?.theme || "").trim().toLowerCase();
      if (["dbe", "exam", "minimal", "mono", "monochrome"].includes(explicitTheme)) return true;
      if (["colour", "color", "activity", "notes"].includes(explicitTheme)) return false;
      return false;
    }

    function getNoteVisualLines(bodyText){
      return String(bodyText || "")
        .replace(/\r/g, "")
        .split("\n")
        .map(line => String(line || "").trim())
        .filter(line => line && !/^#/.test(line));
    }

    function renderNoteTableBlock(rawAttributes, bodyText){
      const attributes = readNoteVisualAttributes(rawAttributes);
      const minimalTheme = useMinimalAssessmentVisualTheme(attributes);
      const lines = getNoteVisualLines(bodyText);
      const rows = lines.map(line =>
        line.split("|").map(cell => String(cell || "").trim())
      );

      if (!rows.length) {
        return noteVisualError(
          "This table has no rows. Add headings and values between [[TABLE]] and [[/TABLE]]."
        );
      }

      const columnCount = Math.max(...rows.map(row => row.length));

      if (columnCount < 2) {
        return noteVisualError(
          "Use the | symbol between table columns."
        );
      }

      const normalisedRows = rows.map(row =>
        Array.from(
          { length: columnCount },
          (_, index) => row[index] || ""
        )
      );

      const headingRow = normalisedRows[0];
      const bodyRows = normalisedRows.slice(1);
      const requestedTitle = String(attributes.title || "").trim();
      const showTitle = !/^(?:0|false|no|off|hide|none)$/i.test(
        String(attributes.show_title ?? attributes.showtitle ?? "true").trim()
      );
      const title = showTitle ? requestedTitle : "";
      const allowedAlignments = ["left", "center", "right"];
      const bodyAlignment = allowedAlignments.includes(String(attributes.align || "").toLowerCase())
        ? String(attributes.align).toLowerCase()
        : "left";
      const headingAlignment = allowedAlignments.includes(String(attributes.header_align || attributes.headeralign || "").toLowerCase())
        ? String(attributes.header_align || attributes.headeralign).toLowerCase()
        : bodyAlignment;
      const firstColumnAlignment = allowedAlignments.includes(String(attributes.first_column || attributes.firstcolumn || "").toLowerCase())
        ? String(attributes.first_column || attributes.firstcolumn).toLowerCase()
        : bodyAlignment;
      const firstColumnAsHeader = /^(?:1|true|yes|on)$/i.test(
        String(attributes.row_headers || attributes.rowheaders || attributes.first_column_header || "").trim()
      );
      const requestedMinWidth = parseNoteGraphNumber(attributes.min_width || attributes.minwidth);
      const tableMinWidth = requestedMinWidth === null
        ? 360
        : Math.max(280, Math.min(1200, requestedMinWidth));
      const renderTableCell = cell => String(cell || "")
        .split(/\[br\]/i)
        .map(part => renderNoteMixedMath(part.trim()))
        .join("<br>");

      const headingHtml =
        "<thead><tr>" +
        headingRow.map(cell =>
          '<th scope="col" style="text-align:' +
          headingAlignment +
          ';">' +
          renderTableCell(cell) +
          "</th>"
        ).join("") +
        "</tr></thead>";

      const bodyHtml = bodyRows.length
        ? "<tbody>" +
          bodyRows.map(row =>
            "<tr>" +
            row.map((cell, index) => {
              const rowHeader = firstColumnAsHeader && index === 0;
              const tag = rowHeader ? "th" : "td";
              return '<' + tag + (rowHeader ? ' scope="row"' : '') + ' style="text-align:' +
                (index === 0 ? firstColumnAlignment : bodyAlignment) +
                ';">' +
                renderTableCell(cell) +
                '</' + tag + '>';
            }).join("") +
            "</tr>"
          ).join("") +
          "</tbody>"
        : "";

      return (
        '<div class="noteVisualBlock noteTableBlock' + (minimalTheme ? ' minimalDiagramTheme' : '') + '">' +
          (title
            ? '<div class="noteVisualTitle">' +
              renderNoteVisualTitle(title) +
              "</div>"
            : "") +
          '<div class="noteTableScroll">' +
            '<table class="generatedNoteTable" style="min-width:' + tableMinWidth + 'px;">' +
              headingHtml +
              bodyHtml +
            "</table>" +
          "</div>" +
        "</div>"
      );
    }

    function parseNoteGraphNumber(rawValue){
      const text = String(rawValue ?? "")
        .trim()
        .replace(/[−–—]/g, "-")
        .replace(/,/g, ".")
        .replace(/%$/, "")
        .replace(/\s+/g, "");

      if (!text) return null;

      const fraction = text.match(
        /^([+-]?(?:\d+(?:\.\d+)?|\.\d+))\/([+-]?(?:\d+(?:\.\d+)?|\.\d+))$/
      );

      if (fraction) {
        const numerator = Number(fraction[1]);
        const denominator = Number(fraction[2]);
        if (
          Number.isFinite(numerator) &&
          Number.isFinite(denominator) &&
          denominator !== 0
        ) {
          return numerator / denominator;
        }
        return null;
      }

      const value = Number(text);
      return Number.isFinite(value) ? value : null;
    }

    function formatNoteGraphNumber(value){
      const number = Number(value);
      if (!Number.isFinite(number)) return "";
      if (Math.abs(number) < 1e-12) return "0";
      return String(Number(number.toFixed(3)));
    }

    function renderNoteGraphBlock(rawAttributes, bodyText){
      const attributes = readNoteVisualAttributes(rawAttributes);
      const minimalTheme = useMinimalAssessmentVisualTheme(attributes);
      const primaryColour = minimalTheme ? "#111827" : "#0b5fa5";
      const accentColour = minimalTheme ? "#374151" : "#c2410c";
      const barColour = minimalTheme ? "#d1d5db" : "#c9a227";
      const graphType = ["line", "bar", "scatter", "histogram"].includes(
        String(attributes.type || "line").toLowerCase()
      )
        ? String(attributes.type || "line").toLowerCase()
        : "line";

      const title = String(attributes.title || "Graph").trim();
      const xLabel = String(attributes.x || attributes.xlabel || "x").trim();
      const yLabel = String(attributes.y || attributes.ylabel || "y").trim();
      const decimalSeparator = /^(?:comma|,|south-african|sa)$/i.test(
        String(attributes.decimal_separator || attributes.decimal || "").trim()
      ) ? "," : ".";
      const formatGraphDisplayNumber = value => {
        const formatted = formatNoteGraphNumber(value);
        return decimalSeparator === "," ? formatted.replace(".", ",") : formatted;
      };
      const lines = getNoteVisualLines(bodyText);
      const points = [];

      lines.forEach((line, index) => {
        const parts = line.split("|").map(part => String(part || "").trim());
        if (parts.length < 2) return;

        if (graphType === "bar") {
          const yValue = parseNoteGraphNumber(parts[1]);
          if (yValue === null) return;
          points.push({
            label: parts[0] || "Item " + (index + 1),
            x: points.length,
            y: yValue
          });
          return;
        }

        if (graphType === "histogram") {
          let lower = null;
          let upper = null;
          let frequency = null;

          if (parts.length >= 3) {
            lower = parseNoteGraphNumber(parts[0]);
            upper = parseNoteGraphNumber(parts[1]);
            frequency = parseNoteGraphNumber(parts[2]);
          } else {
            const interval = String(parts[0] || "").match(
              /^\s*([+-]?(?:\d+(?:[.,]\d+)?|[.,]\d+))\s*(?:-|–|—|to)\s*([+-]?(?:\d+(?:[.,]\d+)?|[.,]\d+))\s*$/i
            );
            if (interval) {
              lower = parseNoteGraphNumber(interval[1]);
              upper = parseNoteGraphNumber(interval[2]);
            }
            frequency = parseNoteGraphNumber(parts[1]);
          }

          if (lower === null || upper === null || frequency === null || !(upper > lower)) return;
          points.push({ x1: lower, x2: upper, x: (lower + upper) / 2, y: frequency });
          return;
        }

        const xValue = parseNoteGraphNumber(parts[0]);
        const yValue = parseNoteGraphNumber(parts[1]);
        if (xValue === null || yValue === null) return;
        points.push({ x: xValue, y: yValue });
      });

      if (points.length < 1) {
        return noteVisualError(
          "This graph has no valid data. Use one row per point, for example: 1 | 2."
        );
      }

      if (!["bar", "histogram"].includes(graphType) && points.length < 2) {
        return noteVisualError(
          "A line or scatter graph needs at least two x | y points."
        );
      }

      const width = 760;
      const height = 390;
      const margin = { left: 72, right: 28, top: 24, bottom: 72 };
      const plotWidth = width - margin.left - margin.right;
      const plotHeight = height - margin.top - margin.bottom;
      const yValues = points.map(point => point.y);

      let yMin = Math.min(0, ...yValues);
      let yMax = Math.max(0, ...yValues);
      const requestedYMin = parseNoteGraphNumber(attributes.ymin);
      const requestedYMax = parseNoteGraphNumber(attributes.ymax);
      if (requestedYMin !== null) yMin = requestedYMin;
      if (requestedYMax !== null) yMax = requestedYMax;

      if (Math.abs(yMax - yMin) < 1e-12) {
        const expansion = Math.max(1, Math.abs(yMax) * 0.2);
        yMin -= expansion;
        yMax += expansion;
      }

      let xMin = 0;
      let xMax = Math.max(1, points.length - 1);

      if (graphType !== "bar") {
        const xValues = graphType === "histogram"
          ? points.flatMap(point => [point.x1, point.x2])
          : points.map(point => point.x);
        xMin = Math.min(0, ...xValues);
        xMax = Math.max(0, ...xValues);

        if (graphType === "histogram") {
          xMin = Math.min(...xValues);
          xMax = Math.max(...xValues);
        }

        const requestedXMin = parseNoteGraphNumber(attributes.xmin);
        const requestedXMax = parseNoteGraphNumber(attributes.xmax);
        if (requestedXMin !== null) xMin = requestedXMin;
        if (requestedXMax !== null) xMax = requestedXMax;

        if (Math.abs(xMax - xMin) < 1e-12) {
          const expansion = Math.max(1, Math.abs(xMax) * 0.2);
          xMin -= expansion;
          xMax += expansion;
        }
      }

      const toX = value =>
        margin.left +
        ((Number(value) - xMin) / (xMax - xMin)) * plotWidth;

      const toY = value =>
        margin.top +
        ((yMax - Number(value)) / (yMax - yMin)) * plotHeight;

      const horizontalAxisY = Math.max(
        margin.top,
        Math.min(margin.top + plotHeight, toY(0))
      );

      const verticalAxisX = ["bar", "histogram"].includes(graphType)
        ? margin.left
        : Math.max(
            margin.left,
            Math.min(margin.left + plotWidth, toX(0))
          );

      const isAngularLineGraph = graphType === "line" &&
        /(?:\\?(?:sin|cos|tan)\b|trigonom|degrees?)/i.test([title, xLabel, yLabel].join(" "));
      const angularTickLabelY = horizontalAxisY + 18 <= margin.top + plotHeight - 2
        ? horizontalAxisY + 18
        : horizontalAxisY - 8;

      const svgParts = [];
      const axisMarkerId = "noteAxisArrow" + (++noteVisualSvgSequence);
      svgParts.push('<defs><marker id="' + axisMarkerId + '" viewBox="0 0 10 10" refX="8.2" refY="5" markerWidth="3.2" markerHeight="3.2" orient="auto-start-reverse"><path d="M 1 1 L 9 5 L 1 9 z" fill="#111827" /></marker></defs>');
      const buildNoteGraphTicks = (min, max, rawStep, fallbackCount) => {
        const explicitStep = parseNoteGraphNumber(rawStep);
        if (explicitStep !== null && explicitStep > 0) {
          const ticks = [];
          const first = min;
          for (let value = first, guard = 0; value <= max + 1e-10 && guard < 200; value += explicitStep, guard += 1) {
            ticks.push(Number(value.toFixed(10)));
          }
          return ticks;
        }
        return Array.from({ length: fallbackCount + 1 }, (_, index) =>
          min + ((max - min) * index) / fallbackCount
        );
      };
      const yTicks = buildNoteGraphTicks(yMin, yMax, attributes.ystep || attributes.ytick, 5);

      yTicks.forEach(value => {
        const y = toY(value);

        svgParts.push(
          '<line x1="' + margin.left + '" y1="' + y.toFixed(2) +
          '" x2="' + (margin.left + plotWidth) + '" y2="' + y.toFixed(2) +
          '" stroke="#e2e8f0" stroke-width="1" />'
        );

        svgParts.push(
          '<text x="' + (margin.left - 10) + '" y="' + (y + 4).toFixed(2) +
          '" text-anchor="end" font-size="11" fill="#475569">' +
          escapeHtml(formatGraphDisplayNumber(value)) +
          "</text>"
        );
      });

      if (graphType === "bar") {
        const slotWidth = plotWidth / Math.max(1, points.length);
        const barWidth = Math.max(12, Math.min(70, slotWidth * 0.58));
        const zeroY = toY(0);

        points.forEach((point, index) => {
          const centreX = margin.left + slotWidth * (index + 0.5);
          const valueY = toY(point.y);
          const rectY = Math.min(zeroY, valueY);
          const rectHeight = Math.max(1, Math.abs(zeroY - valueY));

          svgParts.push(
            '<rect x="' + (centreX - barWidth / 2).toFixed(2) +
            '" y="' + rectY.toFixed(2) +
            '" width="' + barWidth.toFixed(2) +
            '" height="' + rectHeight.toFixed(2) +
            '" rx="3" fill="' + barColour + '" stroke="' + (minimalTheme ? "#4b5563" : barColour) + '" stroke-width="1" />'
          );

          svgParts.push(
            '<text x="' + centreX.toFixed(2) +
            '" y="' + (rectY - 6).toFixed(2) +
            '" text-anchor="middle" font-size="11" font-weight="400" fill="#334155">' +
            escapeHtml(formatGraphDisplayNumber(point.y)) +
            "</text>"
          );

          const labelY = margin.top + plotHeight + 22;
          const transform = points.length > 6
            ? ' transform="rotate(-28 ' + centreX.toFixed(2) + " " + labelY + ')"'
            : "";

          svgParts.push(
            '<text x="' + centreX.toFixed(2) +
            '" y="' + labelY +
            '" text-anchor="' + (points.length > 6 ? "end" : "middle") +
            '" font-size="11" fill="#334155"' + transform + ">" +
            escapeHtml(point.label) +
            "</text>"
          );
        });
      } else {
        const xTicks = buildNoteGraphTicks(xMin, xMax, attributes.xstep || attributes.xtick, 5);

        xTicks.forEach(value => {
          const x = toX(value);

          svgParts.push(
            '<line x1="' + x.toFixed(2) + '" y1="' + margin.top +
            '" x2="' + x.toFixed(2) + '" y2="' + (margin.top + plotHeight) +
            '" stroke="#f1f5f9" stroke-width="1" />'
          );

          svgParts.push(
            '<text x="' + x.toFixed(2) +
            '" y="' + (isAngularLineGraph ? angularTickLabelY.toFixed(2) : (margin.top + plotHeight + 22)) +
            '" text-anchor="middle" font-size="11" fill="#475569"' +
            (isAngularLineGraph ? ' style="paint-order:stroke;stroke:#fff;stroke-width:3px;stroke-linejoin:round"' : '') + '>' +
            escapeHtml(formatGraphDisplayNumber(value) + (isAngularLineGraph ? "°" : "")) +
            "</text>"
          );
        });

        if (graphType === "histogram") {
          const zeroY = toY(0);
          [...points].sort((left, right) => left.x1 - right.x1).forEach(point => {
            const leftX = toX(point.x1);
            const rightX = toX(point.x2);
            const valueY = toY(point.y);
            const rectY = Math.min(zeroY, valueY);
            const rectHeight = Math.max(1, Math.abs(zeroY - valueY));

            svgParts.push(
              '<rect x="' + leftX.toFixed(2) +
              '" y="' + rectY.toFixed(2) +
              '" width="' + Math.max(1, rightX - leftX).toFixed(2) +
              '" height="' + rectHeight.toFixed(2) +
              '" fill="' + barColour +
              '" stroke="#4b5563" stroke-width="1" vector-effect="non-scaling-stroke" />'
            );

            svgParts.push(
              '<text x="' + ((leftX + rightX) / 2).toFixed(2) +
              '" y="' + Math.max(margin.top + 11, rectY - 6).toFixed(2) +
              '" text-anchor="middle" font-size="11" font-weight="400" fill="#334155">' +
              escapeHtml(formatGraphDisplayNumber(point.y)) +
              '</text>'
            );
          });
        } else {
          const orderedPoints = graphType === "line"
            ? [...points].sort((left, right) => left.x - right.x)
            : points;
          let hideLinePoints = false;

          if (graphType === "line") {
            const smoothPreference = String(attributes.smooth || attributes.curve || "").trim();
            const smoothDisabled = /^(?:0|false|no|off|straight)$/i.test(smoothPreference);
            const smoothRequested = /^(?:1|true|yes|on|smooth|curve)$/i.test(smoothPreference);
            const trigGraphContext = [title, xLabel, yLabel].join(" ");
            const isTrigonometricLine = /(?:\\?(?:sin|cos|tan)\b|trigonom|degrees?)/i.test(trigGraphContext);
            const useSmoothCurve = orderedPoints.length > 2 && !smoothDisabled && (smoothRequested || isTrigonometricLine);
            hideLinePoints = useSmoothCurve;
            const plottedPoints = orderedPoints.map(point => ({
              x: toX(point.x),
              y: toY(point.y)
            }));

            if (useSmoothCurve) {
              /* Catmull-Rom converted to cubic Bezier: the curve passes through
                 every supplied point and has a continuous tangent at each one. */
              let curvePath = "M " + plottedPoints[0].x.toFixed(2) + " " + plottedPoints[0].y.toFixed(2);
              for (let index = 0; index < plottedPoints.length - 1; index += 1) {
                const previous = plottedPoints[Math.max(0, index - 1)];
                const start = plottedPoints[index];
                const end = plottedPoints[index + 1];
                const next = plottedPoints[Math.min(plottedPoints.length - 1, index + 2)];
                const firstControl = {
                  x: start.x + (end.x - previous.x) / 6,
                  y: start.y + (end.y - previous.y) / 6
                };
                const secondControl = {
                  x: end.x - (next.x - start.x) / 6,
                  y: end.y - (next.y - start.y) / 6
                };
                curvePath += " C " + firstControl.x.toFixed(2) + " " + firstControl.y.toFixed(2) +
                  " " + secondControl.x.toFixed(2) + " " + secondControl.y.toFixed(2) +
                  " " + end.x.toFixed(2) + " " + end.y.toFixed(2);
              }
              const smoothStrokeColour = minimalTheme ? "#475569" : primaryColour;
              const smoothStrokeWidth = minimalTheme ? 2.1 : 2.4;
              svgParts.push(
                '<path d="' + curvePath +
                '" fill="none" stroke="' + smoothStrokeColour + '" stroke-width="' + smoothStrokeWidth + '" vector-effect="non-scaling-stroke" stroke-linejoin="round" stroke-linecap="round" shape-rendering="geometricPrecision" />'
              );
            } else {
              const polylinePoints = plottedPoints
                .map(point => point.x.toFixed(2) + "," + point.y.toFixed(2))
                .join(" ");
              svgParts.push(
                '<polyline points="' + polylinePoints +
                '" fill="none" stroke="' + primaryColour + '" stroke-width="3" vector-effect="non-scaling-stroke" stroke-linejoin="round" stroke-linecap="round" />'
              );
            }
          }

          if (!hideLinePoints) {
            orderedPoints.forEach(point => {
              svgParts.push(
                '<circle cx="' + toX(point.x).toFixed(2) +
                '" cy="' + toY(point.y).toFixed(2) +
                '" r="' + (graphType === "scatter" ? 5 : 4) +
                '" fill="' + (graphType === "scatter" ? accentColour : primaryColour) +
                '" stroke="#fff" stroke-width="1.5" />'
              );
            });
          }
        }
      }

      svgParts.push(
        '<line x1="' + margin.left + '" y1="' + horizontalAxisY.toFixed(2) +
        '" x2="' + (margin.left + plotWidth) + '" y2="' + horizontalAxisY.toFixed(2) +
        '" stroke="#111827" stroke-width="1.1" vector-effect="non-scaling-stroke" marker-end="url(#' + axisMarkerId + ')" />'
      );

      svgParts.push(
        '<line x1="' + verticalAxisX.toFixed(2) + '" y1="' + margin.top +
        '" x2="' + verticalAxisX.toFixed(2) + '" y2="' + (margin.top + plotHeight) +
        '" stroke="#111827" stroke-width="1.1" vector-effect="non-scaling-stroke"' +
        (isAngularLineGraph ? ' marker-start="url(#' : ' marker-end="url(#') + axisMarkerId + ')" />'
      );

      svgParts.push(
        '<text x="' + (isAngularLineGraph ? (margin.left + plotWidth + 12) : (margin.left + plotWidth / 2)).toFixed(2) +
        '" y="' + (isAngularLineGraph ? (horizontalAxisY - 7).toFixed(2) : (height - 14)) +
        '" text-anchor="middle" font-size="' + (isAngularLineGraph ? 13 : 12) + '" font-weight="400" fill="#111827"' +
        (isAngularLineGraph ? ' font-family="Times New Roman, Times, serif" font-style="italic" style="paint-order:stroke;stroke:#fff;stroke-width:3px;stroke-linejoin:round"' : '') + '>' +
        escapeHtml(isAngularLineGraph ? "x" : xLabel) +
        "</text>"
      );

      if (isAngularLineGraph) {
        svgParts.push(
          '<text x="' + (verticalAxisX + 10).toFixed(2) + '" y="' + (margin.top - 7) +
          '" text-anchor="middle" font-size="13" font-weight="400" fill="#111827" font-family="Times New Roman, Times, serif" font-style="italic" style="paint-order:stroke;stroke:#fff;stroke-width:3px;stroke-linejoin:round">y</text>'
        );
      } else {
        svgParts.push(
          '<text x="18" y="' + (margin.top + plotHeight / 2).toFixed(2) +
          '" text-anchor="middle" font-size="12" font-weight="400" fill="#111827"' +
          ' transform="rotate(-90 18 ' + (margin.top + plotHeight / 2).toFixed(2) + ')">' +
          escapeHtml(yLabel) +
          "</text>"
        );
      }

      return (
        '<div class="noteVisualBlock noteGraphBlock' + (minimalTheme ? ' minimalDiagramTheme' : '') + '">' +
          (title
            ? '<div class="noteVisualTitle">' + renderNoteVisualTitle(title) + "</div>"
            : "") +
          '<div class="generatedNoteGraphWrap">' +
            '<svg class="generatedNoteGraph" viewBox="0 0 ' + width + " " + height +
            '" role="img" aria-label="' + escapeHtml(title || graphType + " graph") + '">' +
              svgParts.join("") +
            "</svg>" +
          "</div>" +
        "</div>"
      );
    }

    function renderPatternBlock(rawAttributes, bodyText){
      const attributes = readNoteVisualAttributes(rawAttributes);
      const minimalTheme = useMinimalAssessmentVisualTheme(attributes);
      const requestedTitle = String(attributes.title || "Geometric pattern").trim();
      const showTitle = !/^(?:0|false|no|off|hide|none)$/i.test(
        String(attributes.show_title ?? attributes.showtitle ?? "true").trim()
      );
      const title = showTitle ? requestedTitle : "";
      const rawShape = String(attributes.shape || attributes.type || "matchstick_chain")
        .trim().toLowerCase().replace(/[\s-]+/g, "_");
      const shapeAliases = {
        matchstick: "matchstick_chain",
        matchsticks: "matchstick_chain",
        matchstick_pattern: "matchstick_chain",
        triangle: "matchstick_chain",
        triangles: "matchstick_chain",
        triangle_pattern: "matchstick_chain",
        triangle_chain: "matchstick_chain",
        hexagon: "matchstick_chain",
        hexagons: "matchstick_chain",
        hexagon_pattern: "matchstick_chain",
        hexagon_chain: "matchstick_chain",
        rack: "matchstick_chain",
        racks: "matchstick_chain"
      };
      const shape = shapeAliases[rawShape] || rawShape;

      if (shape !== "matchstick_chain") {
        return noteVisualError(
          'Pattern shape must be "matchstick_chain".'
        );
      }

      const sourceLines = getNoteVisualLines(bodyText);
      const stages = [];
      const invalidRows = [];
      sourceLines.forEach((line, index) => {
        const parts = line.split("|").map(part => String(part || "").trim());
        const caption = parts.length > 1
          ? (parts[0] || "Pattern " + (index + 1))
          : "Pattern " + (index + 1);
        const rawCount = parts.length > 1 ? parts[1] : parts[0];
        const parsedCount = parseNoteGraphNumber(rawCount);
        const count = parsedCount === null ? null : Math.round(parsedCount);
        if (count === null || count < 1 || count > 12 || Math.abs(parsedCount - count) > 0.000001) {
          invalidRows.push(index + 1);
          return;
        }
        stages.push({ caption, count });
      });

      if (!sourceLines.length) {
        return noteVisualError(
          "This pattern has no stages. Add each stage as: Pattern 1 | 1."
        );
      }
      if (invalidRows.length) {
        return noteVisualError(
          "Pattern row" + (invalidRows.length === 1 ? " " : "s ") +
          invalidRows.join(", ") +
          " must contain a whole-number shape count from 1 to 12."
        );
      }
      if (stages.length > 6) {
        return noteVisualError(
          "Use no more than 6 stages so that the complete pattern remains readable."
        );
      }

      const matchstickSide = 58;
      const arrowLength = 46;
      const shapeHeight = matchstickSide;
      const diagramWidthFor = count => matchstickSide * count + arrowLength;
      const cellPadding = 34;
      const stageGap = 28;
      const stageWidths = stages.map(stage => diagramWidthFor(stage.count) + cellPadding);
      const contentWidth = stageWidths.reduce((sum, value) => sum + value, 0) +
        stageGap * Math.max(0, stages.length - 1);
      const width = Math.max(760, contentWidth + 48);
      const diagramTop = 26;
      const captionY = diagramTop + shapeHeight + 30;
      const height = captionY + 24;
      const requestedStrokeWidth = parseNoteGraphNumber(attributes.stroke_width || attributes.strokewidth);
      const strokeWidth = requestedStrokeWidth === null
        ? 3
        : Math.max(1.8, Math.min(4, requestedStrokeWidth));
      const stroke = "#4b5563";
      const svg = [];
      let cursorX = (width - contentWidth) / 2;

      const pointKey = point => Number(point.x).toFixed(2) + "," + Number(point.y).toFixed(2);
      const edgeKey = (first, second) => {
        const keys = [pointKey(first), pointKey(second)].sort();
        return keys[0] + "|" + keys[1];
      };

      stages.forEach((stage, stageIndex) => {
        const cellWidth = stageWidths[stageIndex];
        const diagramWidth = diagramWidthFor(stage.count);
        const stageX = cursorX + (cellWidth - diagramWidth) / 2;
        const edges = new Map();
        const joints = new Map();
        const addEdge = (first, second) => {
          const key = edgeKey(first, second);
          if (!edges.has(key)) edges.set(key, [first, second]);
          joints.set(pointKey(first), first);
          joints.set(pointKey(second), second);
        };

        const top = diagramTop;
        const bottom = diagramTop + matchstickSide;
        for (let index = 0; index < stage.count; index += 1) {
          const left = stageX + index * matchstickSide;
          const right = left + matchstickSide;
          addEdge({ x:left, y:top }, { x:right, y:top });
          addEdge({ x:right, y:top }, { x:right, y:bottom });
          addEdge({ x:right, y:bottom }, { x:left, y:bottom });
          addEdge({ x:left, y:bottom }, { x:left, y:top });
        }
        const arrowBaseX = stageX + stage.count * matchstickSide;
        const arrowTip = { x:arrowBaseX + arrowLength, y:diagramTop + matchstickSide / 2 };
        addEdge({ x:arrowBaseX, y:top }, arrowTip);
        addEdge(arrowTip, { x:arrowBaseX, y:bottom });

        edges.forEach(edge => {
          const first = edge[0];
          const second = edge[1];
          svg.push(
            '<line x1="' + first.x.toFixed(2) + '" y1="' + first.y.toFixed(2) +
            '" x2="' + second.x.toFixed(2) + '" y2="' + second.y.toFixed(2) +
            '" stroke="' + stroke + '" stroke-width="' + strokeWidth +
            '" vector-effect="non-scaling-stroke" stroke-linecap="round" stroke-linejoin="round" />'
          );
        });

        joints.forEach(joint => {
          svg.push(
            '<circle cx="' + joint.x.toFixed(2) + '" cy="' + joint.y.toFixed(2) +
            '" r="2.8" fill="#d1d5db" stroke="#111827" stroke-width="0.65" vector-effect="non-scaling-stroke" />'
          );
        });

        svg.push(
          '<text x="' + (cursorX + cellWidth / 2).toFixed(2) + '" y="' + captionY +
          '" text-anchor="middle" font-family="Times New Roman, Times, serif" font-size="14" font-weight="400" fill="#111827">' +
          escapeHtml(stage.caption) + '</text>'
        );
        cursorX += cellWidth + stageGap;
      });

      const accessibleTitle = requestedTitle || "Geometric pattern";
      return (
        '<div class="noteVisualBlock notePatternBlock' + (minimalTheme ? ' minimalDiagramTheme' : '') + '">' +
          (title ? '<div class="noteVisualTitle">' + renderNoteVisualTitle(title) + '</div>' : '') +
          '<div class="generatedNoteGraphWrap">' +
            '<svg class="generatedNoteDiagram generatedNotePattern" viewBox="0 0 ' + width + ' ' + height +
            '" role="img" aria-label="' + escapeHtml(accessibleTitle) + '">' +
              svg.join("") +
            '</svg>' +
          '</div>' +
        '</div>'
      );
    }

    function renderRuleDiagramBlock(rawAttributes, bodyText){
      const attributes = readNoteVisualAttributes(rawAttributes);
      const minimalTheme = useMinimalAssessmentVisualTheme(attributes);
      const requestedTitle = String(attributes.title || "Input-output rule").trim();
      const showTitle = !/^(?:0|false|no|off|hide|none)$/i.test(
        String(attributes.show_title ?? attributes.showtitle ?? "true").trim()
      );
      const title = showTitle ? requestedTitle : "";
      const inputLabel = noteSvgLabel(attributes.input_label || attributes.input || "x");
      const outputLabel = noteSvgLabel(attributes.output_label || attributes.output || "y");
      const ruleLabel = noteSvgLabel(attributes.rule || attributes.formula || "3x + 1")
        .replace(/^\$|\$$/g, "");
      const rows = [];
      const invalidRows = [];

      getNoteVisualLines(bodyText).forEach((line, index) => {
        const parts = line.split("|").map(part => String(part || "").trim());
        if (parts.length < 2 || !parts[0] || !parts[1]) {
          invalidRows.push(index + 1);
          return;
        }
        rows.push({ input:noteSvgLabel(parts[0]), output:noteSvgLabel(parts[1]) });
      });

      if (!rows.length && !invalidRows.length) {
        return noteVisualError(
          "This rule diagram has no values. Add each mapping as: input | output."
        );
      }
      if (invalidRows.length) {
        return noteVisualError(
          "Rule-diagram row" + (invalidRows.length === 1 ? " " : "s ") +
          invalidRows.join(", ") + " must use: input | output."
        );
      }
      if (rows.length > 8) {
        return noteVisualError(
          "Use no more than 8 input-output rows so that the rule diagram remains readable."
        );
      }

      const width = 760;
      const tableWidth = 76;
      const rowHeight = 34;
      const headerHeight = 34;
      const diagramTop = 26;
      const leftX = 88;
      const rightX = width - leftX - tableWidth;
      const tableHeight = headerHeight + rows.length * rowHeight;
      const height = diagramTop + tableHeight + 28;
      const centreY = diagramTop + headerHeight + rows.length * rowHeight / 2;
      const ruleBoxWidth = Math.max(96, Math.min(176, Array.from(ruleLabel).length * 8 + 32));
      const ruleBoxHeight = 42;
      const ruleLeft = width / 2 - ruleBoxWidth / 2;
      const ruleRight = width / 2 + ruleBoxWidth / 2;
      const ruleTop = centreY - ruleBoxHeight / 2;
      const markerId = "ruleArrow" + (++noteVisualSvgSequence);
      const svg = [];

      svg.push(
        '<defs><marker id="' + markerId + '" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="3" markerHeight="3" orient="auto">' +
          '<path d="M 1 1 L 9 5 L 1 9 z" fill="#000000" />' +
        '</marker></defs>'
      );

      rows.forEach((row, index) => {
        const rowY = diagramTop + headerHeight + index * rowHeight + rowHeight / 2;
        const leftControlX = leftX + tableWidth + (ruleLeft - leftX - tableWidth) * 0.58;
        const rightControlX = ruleRight + (rightX - ruleRight) * 0.42;
        svg.push(
          '<path d="M ' + (leftX + tableWidth).toFixed(2) + ' ' + rowY.toFixed(2) +
          ' C ' + leftControlX.toFixed(2) + ' ' + rowY.toFixed(2) + ', ' +
          (ruleLeft - 20).toFixed(2) + ' ' + centreY.toFixed(2) + ', ' +
          ruleLeft.toFixed(2) + ' ' + centreY.toFixed(2) +
          '" fill="none" stroke="#000000" stroke-width="1" vector-effect="non-scaling-stroke" />'
        );
        svg.push(
          '<path d="M ' + ruleRight.toFixed(2) + ' ' + centreY.toFixed(2) +
          ' C ' + (ruleRight + 20).toFixed(2) + ' ' + centreY.toFixed(2) + ', ' +
          rightControlX.toFixed(2) + ' ' + rowY.toFixed(2) + ', ' +
          rightX.toFixed(2) + ' ' + rowY.toFixed(2) +
          '" fill="none" stroke="#000000" stroke-width="1" vector-effect="non-scaling-stroke" marker-end="url(#' + markerId + ')" />'
        );
      });

      const drawTable = (x, heading, key) => {
        svg.push(
          '<rect x="' + x + '" y="' + diagramTop + '" width="' + tableWidth + '" height="' + headerHeight +
          '" fill="#ffffff" stroke="#000000" stroke-width="1" vector-effect="non-scaling-stroke" />'
        );
        svg.push(
          '<text x="' + (x + tableWidth / 2) + '" y="' + (diagramTop + 22) +
          '" text-anchor="middle" font-family="Times New Roman, Times, serif" font-size="14" font-style="italic" font-weight="400" fill="#111827">' +
          escapeHtml(heading) + '</text>'
        );
        rows.forEach((row, index) => {
          const y = diagramTop + headerHeight + index * rowHeight;
          svg.push(
            '<rect x="' + x + '" y="' + y + '" width="' + tableWidth + '" height="' + rowHeight +
            '" fill="#ffffff" stroke="#000000" stroke-width="1" vector-effect="non-scaling-stroke" />'
          );
          svg.push(
            '<text x="' + (x + tableWidth / 2) + '" y="' + (y + 22) +
            '" text-anchor="middle" font-family="Times New Roman, Times, serif" font-size="13" font-weight="400" fill="#111827">' +
            escapeHtml(row[key]) + '</text>'
          );
        });
      };

      drawTable(leftX, inputLabel, "input");
      drawTable(rightX, outputLabel, "output");
      svg.push(
        '<rect x="' + ruleLeft.toFixed(2) + '" y="' + ruleTop.toFixed(2) +
        '" width="' + ruleBoxWidth.toFixed(2) + '" height="' + ruleBoxHeight +
        '" fill="#ffffff" stroke="#000000" stroke-width="1.1" vector-effect="non-scaling-stroke" />'
      );
      svg.push(
        '<text x="' + (width / 2).toFixed(2) + '" y="' + (centreY + 5).toFixed(2) +
        '" text-anchor="middle" font-family="Times New Roman, Times, serif" font-size="16" font-weight="400" fill="#111827">' +
        escapeHtml(ruleLabel) + '</text>'
      );

      const accessibleTitle = requestedTitle || "Input-output rule";
      return (
        '<div class="noteVisualBlock noteRuleBlock' + (minimalTheme ? ' minimalDiagramTheme' : '') + '">' +
          (title ? '<div class="noteVisualTitle">' + renderNoteVisualTitle(title) + '</div>' : '') +
          '<div class="generatedNoteGraphWrap">' +
            '<svg class="generatedNoteDiagram generatedNoteRule" viewBox="0 0 ' + width + ' ' + height +
            '" role="img" aria-label="' + escapeHtml(accessibleTitle + ". Rule " + ruleLabel) + '">' +
              svg.join("") +
            '</svg>' +
          '</div>' +
        '</div>'
      );
    }

    function renderHistogramBlock(rawAttributes, bodyText){
      return renderNoteGraphBlock(
        'type="histogram" ' + String(rawAttributes || ""),
        bodyText
      );
    }

    function renderPieChartBlock(rawAttributes, bodyText){
      const attributes = readNoteVisualAttributes(rawAttributes);
      const minimalTheme = useMinimalAssessmentVisualTheme(attributes);
      const sourceLines = getNoteVisualLines(bodyText);
      const segments = [];
      const invalidRows = [];

      sourceLines.forEach((line, index) => {
        const parts = line.split("|").map(part => String(part || "").trim());
        const label = parts[0] || "Category " + (index + 1);
        const value = parts.length >= 2 ? parseNoteGraphNumber(parts[1]) : null;

        if (parts.length < 2 || value === null || value < 0) {
          invalidRows.push(index + 1);
          return;
        }

        segments.push({ label, value });
      });

      if (!sourceLines.length) {
        return noteVisualError(
          "This pie chart has no data. Add each section as: Category | value."
        );
      }

      if (invalidRows.length) {
        return noteVisualError(
          "Pie-chart row" + (invalidRows.length === 1 ? " " : "s ") +
          invalidRows.join(", ") +
          " must use a label and a non-negative number: Category | value."
        );
      }

      if (segments.length > 12) {
        return noteVisualError(
          "Use no more than 12 sections so that the pie chart and legend remain readable."
        );
      }

      const total = segments.reduce((sum, segment) => sum + segment.value, 0);
      const positiveSegments = segments.filter(segment => segment.value > 0);

      if (!(total > 0) || positiveSegments.length < 2) {
        return noteVisualError(
          "A pie chart needs at least two sections with values greater than zero."
        );
      }

      const requestedTitle = String(attributes.title || "Pie chart").trim();
      const showTitle = !/^(?:0|false|no|off|hide|none)$/i.test(
        String(attributes.show_title ?? attributes.showtitle ?? "true").trim()
      );
      const title = showTitle ? requestedTitle : "";
      const labelsModeRaw = String(
        attributes.labels || attributes.label || attributes.data_labels || "percent"
      ).trim().toLowerCase();
      const labelsMode = ["percent", "value", "both", "category", "none"].includes(labelsModeRaw)
        ? labelsModeRaw
        : "percent";
      const showLegend = !/^(?:0|false|no|off|hide|none)$/i.test(
        String(attributes.show_legend ?? attributes.legend ?? "true").trim()
      );
      const requestedPrecision = parseNoteGraphNumber(attributes.precision);
      const precision = requestedPrecision === null
        ? 0
        : Math.max(0, Math.min(2, Math.round(requestedPrecision)));
      const decimalSeparator = /^(?:comma|,|south-african|sa)$/i.test(
        String(attributes.decimal_separator || attributes.decimal || "").trim()
      ) ? "," : ".";

      const formatPieValue = value => {
        const number = Number(value);
        if (!Number.isFinite(number)) return "";
        const formatted = String(Number(number.toFixed(3)));
        return decimalSeparator === "," ? formatted.replace(".", ",") : formatted;
      };

      const formatPiePercent = value => {
        const formatted = Number(value).toFixed(precision);
        return decimalSeparator === "," ? formatted.replace(".", ",") : formatted;
      };

      const colourPalette = minimalTheme
        ? [
            "#ffffff", "#e5e7eb", "#cbd5e1", "#9ca3af",
            "#6b7280", "#f3f4f6", "#d1d5db", "#94a3b8",
            "#f9fafb", "#b8c0cc", "#7d8796", "#eef0f3"
          ]
        : [
            "#60a5fa", "#f59e0b", "#34d399", "#a78bfa",
            "#f87171", "#22d3ee", "#fbbf24", "#94a3b8",
            "#818cf8", "#2dd4bf", "#fb7185", "#a3e635"
          ];

      const width = 760;
      const legendColumns = showLegend && segments.length > 8 ? 2 : 1;
      const legendRows = showLegend ? Math.ceil(segments.length / legendColumns) : 0;
      const height = showLegend ? Math.max(370, 78 + legendRows * 52) : 370;
      const centreX = showLegend ? (legendColumns === 2 ? 178 : 216) : width / 2;
      const centreY = height / 2;
      const radius = Math.min(132, Math.max(104, height / 2 - 42));
      const legendStartX = legendColumns === 2 ? 336 : 414;
      const legendColumnWidth = legendColumns === 2 ? 202 : 310;
      const legendLabelLimit = legendColumns === 2 ? 20 : 32;
      const legendItemGap = 38;
      const legendContentHeight = legendRows > 0
        ? (legendRows - 1) * legendItemGap + 18
        : 0;
      const legendStartY = Math.max(18, Math.round((height - legendContentHeight) / 2));
      const svg = [];

      const wrapLegendLabel = label => {
        const text = String(label || "").trim();
        if (text.length <= legendLabelLimit) return [text];

        const words = text.split(/\s+/).filter(Boolean);
        const lines = [""];
        words.forEach(word => {
          const current = lines[lines.length - 1];
          if (!current || (current + " " + word).trim().length <= legendLabelLimit) {
            lines[lines.length - 1] = (current + " " + word).trim();
          } else if (lines.length < 2) {
            lines.push(word);
          } else {
            lines[1] = (lines[1] + " " + word).trim();
          }
        });

        if (lines[1] && lines[1].length > legendLabelLimit + 4) {
          lines[1] = lines[1].slice(0, legendLabelLimit + 1).trimEnd() + "…";
        }
        return lines.slice(0, 2);
      };

      let startAngle = -Math.PI / 2;

      segments.forEach((segment, index) => {
        const fraction = segment.value / total;
        const endAngle = startAngle + fraction * Math.PI * 2;
        const fill = colourPalette[index % colourPalette.length];
        const percent = fraction * 100;
        const ariaText = segment.label + ": " + formatPieValue(segment.value) +
          " (" + formatPiePercent(percent) + "%)";

        if (fraction > 0) {
          if (fraction >= 0.999999) {
            svg.push(
              '<circle cx="' + centreX + '" cy="' + centreY + '" r="' + radius +
              '" fill="' + fill + '" stroke="#000000" stroke-width="1.25" vector-effect="non-scaling-stroke"><title>' +
              escapeHtml(ariaText) + '</title></circle>'
            );
          } else {
            const startX = centreX + radius * Math.cos(startAngle);
            const startY = centreY + radius * Math.sin(startAngle);
            const endX = centreX + radius * Math.cos(endAngle);
            const endY = centreY + radius * Math.sin(endAngle);
            const largeArc = fraction > 0.5 ? 1 : 0;
            const path = [
              "M", centreX.toFixed(2), centreY.toFixed(2),
              "L", startX.toFixed(2), startY.toFixed(2),
              "A", radius, radius, 0, largeArc, 1, endX.toFixed(2), endY.toFixed(2),
              "Z"
            ].join(" ");

            svg.push(
              '<path d="' + path + '" fill="' + fill +
              '" stroke="#000000" stroke-width="1.25" vector-effect="non-scaling-stroke"><title>' +
              escapeHtml(ariaText) + '</title></path>'
            );
          }

          const minimumLabelFraction = labelsMode === "category" ? 0.08 : 0.035;
          if (labelsMode !== "none" && fraction >= minimumLabelFraction) {
            let dataLabel = formatPiePercent(percent) + "%";
            if (labelsMode === "value") dataLabel = formatPieValue(segment.value);
            if (labelsMode === "both") {
              dataLabel = formatPieValue(segment.value) + " · " + formatPiePercent(percent) + "%";
            }
            if (labelsMode === "category") dataLabel = segment.label;

            const middleAngle = startAngle + (endAngle - startAngle) / 2;
            const labelRadius = radius * 0.63;
            const labelX = centreX + labelRadius * Math.cos(middleAngle);
            const labelY = centreY + labelRadius * Math.sin(middleAngle) + 4;
            svg.push(
              '<text x="' + labelX.toFixed(2) + '" y="' + labelY.toFixed(2) +
              '" text-anchor="middle" font-size="12" font-weight="400" fill="#000000">' +
              escapeHtml(dataLabel) + '</text>'
            );
          }
        }

        startAngle = endAngle;
      });

      svg.push(
        '<circle cx="' + centreX + '" cy="' + centreY + '" r="' + radius +
        '" fill="none" stroke="#000000" stroke-width="1.25" vector-effect="non-scaling-stroke" />'
      );

      if (showLegend) {
        segments.forEach((segment, index) => {
          const column = Math.floor(index / legendRows);
          const row = index % legendRows;
          const itemX = legendStartX + column * legendColumnWidth;
          const itemY = legendStartY + row * legendItemGap;
          const fill = colourPalette[index % colourPalette.length];
          const legendText = segment.label + " " + formatPieValue(segment.value);
          const labelLines = wrapLegendLabel(legendText);

          svg.push(
            '<rect x="' + itemX + '" y="' + itemY +
            '" width="13" height="13" fill="' + fill +
            '" stroke="#000000" stroke-width="1" vector-effect="non-scaling-stroke" />'
          );

          labelLines.forEach((line, lineIndex) => {
            svg.push(
              '<text x="' + (itemX + 21) + '" y="' + (itemY + 10 + lineIndex * 12) +
              '" font-size="11.5" font-weight="400" fill="#111827">' +
              escapeHtml(line) + '</text>'
            );
          });

        });
      }

      const accessibleTitle = requestedTitle || "Pie chart";

      return (
        '<div class="noteVisualBlock notePieBlock' + (minimalTheme ? ' minimalDiagramTheme' : '') + '">' +
          (title ? '<div class="noteVisualTitle">' + renderNoteVisualTitle(title) + '</div>' : '') +
          '<div class="generatedNoteGraphWrap">' +
            '<svg class="generatedNoteGraph generatedNotePie" viewBox="0 0 ' + width + ' ' + height +
            '" role="img" aria-label="' + escapeHtml(accessibleTitle + ". Total " + formatPieValue(total)) + '">' +
              svg.join("") +
            '</svg>' +
          '</div>' +
        '</div>'
      );
    }

    function noteSvgLabel(value){
      return String(value ?? "")
        .replace(/\\frac\{([^{}]+)\}\{([^{}]+)\}/g, "$1/$2")
        .replace(/\\theta/g, "θ")
        .replace(/\\alpha/g, "α")
        .replace(/\\beta/g, "β")
        .replace(/\\pi/g, "π")
        .replace(/\\times/g, "×")
        .replace(/\\div/g, "÷")
        .replace(/\\(?:left|right)/g, "")
        .replace(/\$|\\\(|\\\)|\\\[|\\\]/g, "")
        .replace(/\^\{([^{}]+)\}/g, "^$1")
        .replace(/(^|[\s(;=])-(?=\d)/g, "$1−")
        .replace(/\s+/g, " ")
        .trim();
    }

    function noteVisualNumber(attributes, key, fallback){
      const cleanedValue = String(attributes[key] ?? "")
        .replace(/\$/g, "")
        .replace(/\\frac\{([^{}]+)\}\{([^{}]+)\}/g, "$1/$2")
        .trim();
      const value = parseNoteGraphNumber(cleanedValue);
      return value === null ? fallback : value;
    }

    function renderBoxPlotBlock(rawAttributes, bodyText){
      const attributes = readNoteVisualAttributes(rawAttributes);
      const minimalTheme = useMinimalAssessmentVisualTheme(attributes);
      const requestedTitle = String(attributes.title || "").trim();
      const showTitle = !/^(?:0|false|no|off|hide|none)$/i.test(
        String(attributes.show_title ?? attributes.showtitle ?? "true").trim()
      );
      const title = showTitle ? requestedTitle : "";
      const accessibleTitle = requestedTitle || "Box-and-whisker plot";
      const sourceLines = getNoteVisualLines(bodyText);
      const rows = sourceLines.map(line => {
        const parts = line.split("|").map(part => String(part || "").trim());
        if (parts.length < 6) return null;
        const values = parts.slice(1, 6).map(parseNoteGraphNumber);
        if (values.some(value => value === null)) return null;
        return {
          label:noteSvgLabel(parts[0] || "Graph"),
          minimum:values[0],
          lowerQuartile:values[1],
          median:values[2],
          upperQuartile:values[3],
          maximum:values[4]
        };
      }).filter(Boolean);

      if (!rows.length) {
        return noteVisualError("Add each box plot as: Graph A | minimum | lower quartile | median | upper quartile | maximum.");
      }
      if (rows.length !== sourceLines.length) {
        return noteVisualError("Every box plot must contain a label followed by five numeric values: minimum | lower quartile | median | upper quartile | maximum.");
      }

      const invalidRow = rows.find(row => !(
        row.minimum <= row.lowerQuartile &&
        row.lowerQuartile <= row.median &&
        row.median <= row.upperQuartile &&
        row.upperQuartile <= row.maximum
      ));
      if (invalidRow) {
        return noteVisualError((invalidRow.label || "A box plot") + " must follow minimum ≤ lower quartile ≤ median ≤ upper quartile ≤ maximum.");
      }

      const observedMinimum = Math.min(...rows.map(row => row.minimum));
      const observedMaximum = Math.max(...rows.map(row => row.maximum));
      const observedSpan = Math.max(1, observedMaximum - observedMinimum);
      const xMin = noteVisualNumber(attributes, "xmin", Math.floor(observedMinimum - observedSpan * .06));
      const xMax = noteVisualNumber(attributes, "xmax", Math.ceil(observedMaximum + observedSpan * .06));
      if (!(xMax > xMin) || observedMinimum < xMin || observedMaximum > xMax) {
        return noteVisualError("The box-plot scale must include every minimum and maximum value.");
      }

      const chooseStep = span => {
        const rough = Math.max(Number.EPSILON, span / 14);
        const power = Math.pow(10, Math.floor(Math.log10(rough)));
        const normalised = rough / power;
        const factor = normalised <= 1.5 ? 1 : normalised <= 3 ? 2 : normalised <= 7 ? 5 : 10;
        return factor * power;
      };
      const majorStep = Math.max(Number.EPSILON, noteVisualNumber(attributes, "step", chooseStep(xMax - xMin)));
      const requestedMinorStep = Math.max(Number.EPSILON, noteVisualNumber(attributes, "minor_step", noteVisualNumber(attributes, "minorstep", majorStep / 2)));
      const minorStep = Math.min(majorStep, requestedMinorStep);
      const width = 760;
      const minimumHeight = rows.length * 96 + 42;
      const defaultHeight = rows.length * 112 + 50;
      const requestedHeight = parseNoteGraphNumber(attributes.height);
      const height = requestedHeight === null
        ? Math.min(700, Math.max(minimumHeight, defaultHeight))
        : Math.min(700, Math.max(minimumHeight, requestedHeight));
      const margin = { left:126, right:34, top:30, bottom:26 };
      const plotWidth = width - margin.left - margin.right;
      const rowBand = (height - margin.top - margin.bottom) / rows.length;
      const toX = value => margin.left + ((Number(value) - xMin) / (xMax - xMin)) * plotWidth;
      const formatValue = value => {
        const rounded = Number(Number(value).toFixed(6));
        return String(Object.is(rounded, -0) ? 0 : rounded).replace(/^-/, "−");
      };
      const isMultiple = (value, step) => {
        const quotient = value / step;
        return Math.abs(quotient - Math.round(quotient)) < 1e-7;
      };
      const stroke = minimalTheme ? "#111827" : "#1f2937";
      const boxFill = minimalTheme ? "#fff" : "#eff6ff";
      const svg = ['<g font-family="Times New Roman, Times, serif" fill="#111827" shape-rendering="geometricPrecision">'];

      rows.forEach((row, index) => {
        const boxY = margin.top + index * rowBand + Math.min(30, rowBand * .3);
        const axisY = boxY + 36;
        const boxHeight = Math.min(30, Math.max(24, rowBand * .27));
        const labelY = boxY + 5;
        svg.push('<text x="18" y="' + labelY.toFixed(2) + '" text-anchor="start" font-size="14" font-weight="400">' + escapeHtml(row.label) + '</text>');
        svg.push('<line x1="' + toX(xMin).toFixed(2) + '" y1="' + axisY.toFixed(2) + '" x2="' + toX(xMax).toFixed(2) + '" y2="' + axisY.toFixed(2) + '" stroke="' + stroke + '" stroke-width="1.05" vector-effect="non-scaling-stroke" />');

        const firstTick = Math.ceil((xMin - 1e-9) / minorStep) * minorStep;
        for (let value = firstTick, guard = 0; value <= xMax + minorStep * 1e-7 && guard < 1000; value += minorStep, guard += 1) {
          const x = toX(value);
          const major = isMultiple(value - xMin, majorStep) || isMultiple(value, majorStep);
          svg.push('<line x1="' + x.toFixed(2) + '" y1="' + axisY.toFixed(2) + '" x2="' + x.toFixed(2) + '" y2="' + (axisY + (major ? 6 : 3.5)).toFixed(2) + '" stroke="' + stroke + '" stroke-width=".9" vector-effect="non-scaling-stroke" />');
          if (major) {
            svg.push('<text x="' + x.toFixed(2) + '" y="' + (axisY + 20).toFixed(2) + '" text-anchor="middle" font-size="11" font-weight="400">' + escapeHtml(formatValue(value)) + '</text>');
          }
        }

        const minimumX = toX(row.minimum);
        const lowerX = toX(row.lowerQuartile);
        const medianX = toX(row.median);
        const upperX = toX(row.upperQuartile);
        const maximumX = toX(row.maximum);
        svg.push('<line x1="' + minimumX.toFixed(2) + '" y1="' + boxY.toFixed(2) + '" x2="' + lowerX.toFixed(2) + '" y2="' + boxY.toFixed(2) + '" stroke="' + stroke + '" stroke-width="1.15" vector-effect="non-scaling-stroke" />');
        svg.push('<line x1="' + upperX.toFixed(2) + '" y1="' + boxY.toFixed(2) + '" x2="' + maximumX.toFixed(2) + '" y2="' + boxY.toFixed(2) + '" stroke="' + stroke + '" stroke-width="1.15" vector-effect="non-scaling-stroke" />');
        svg.push('<rect x="' + lowerX.toFixed(2) + '" y="' + (boxY - boxHeight / 2).toFixed(2) + '" width="' + Math.max(0, upperX - lowerX).toFixed(2) + '" height="' + boxHeight.toFixed(2) + '" fill="' + boxFill + '" stroke="' + stroke + '" stroke-width="1.15" vector-effect="non-scaling-stroke" />');
        svg.push('<line x1="' + medianX.toFixed(2) + '" y1="' + (boxY - boxHeight / 2).toFixed(2) + '" x2="' + medianX.toFixed(2) + '" y2="' + (boxY + boxHeight / 2).toFixed(2) + '" stroke="' + stroke + '" stroke-width="1.15" vector-effect="non-scaling-stroke" />');
        svg.push('<circle cx="' + minimumX.toFixed(2) + '" cy="' + boxY.toFixed(2) + '" r="3" fill="' + stroke + '" />');
        svg.push('<circle cx="' + maximumX.toFixed(2) + '" cy="' + boxY.toFixed(2) + '" r="3" fill="' + stroke + '" />');
      });

      svg.push('</g>');
      return '<div class="noteVisualBlock' + (minimalTheme ? ' minimalDiagramTheme' : '') + '">' +
        (title ? '<div class="noteVisualTitle">' + renderNoteVisualTitle(title) + '</div>' : '') +
        '<div class="generatedNoteGraphWrap"><svg class="generatedNoteDiagram" viewBox="0 0 ' + width + ' ' + height + '" role="img" aria-label="' + escapeHtml(accessibleTitle) + '">' + svg.join("") + '</svg></div></div>';
    }

    function parseAdvancedGraphPoints(bodyText){
      return getNoteVisualLines(bodyText).map(line => {
        if (!/^POINT\s+/i.test(line)) return null;
        const raw = line.replace(/^POINT\s+/i, "");
        const parts = raw.split("|").map(part => part.trim());
        const x = parseNoteGraphNumber(parts[0]);
        const y = parseNoteGraphNumber(parts[1]);
        if (x === null || y === null) return null;
        const label = noteSvgLabel(parts[2] || "");
        const position = String(parts[3] || "").trim().toLowerCase();
        const offsetX = parts[4] !== undefined ? Number(parts[4]) : null;
        const offsetY = parts[5] !== undefined ? Number(parts[5]) : null;
        return {
          x,
          y,
          label,
          position,
          offsetX: Number.isFinite(offsetX) ? offsetX : null,
          offsetY: Number.isFinite(offsetY) ? offsetY : null
        };
      }).filter(Boolean);
    }

    function renderAdvancedCartesianGraph(options){
      const width = 760;
      const height = 410;
      const margin = { left: 72, right: 28, top: 24, bottom: 72 };
      const plotWidth = width - margin.left - margin.right;
      const plotHeight = height - margin.top - margin.bottom;
      const xMin = Number(options.xMin);
      const xMax = Number(options.xMax);
      const yMin = Number(options.yMin);
      const yMax = Number(options.yMax);
      const toX = value => margin.left + ((value - xMin) / (xMax - xMin)) * plotWidth;
      const toY = value => margin.top + ((yMax - value) / (yMax - yMin)) * plotHeight;
      const svg = [];
      const minimalTheme = Boolean(options.minimalTheme);
      const showGrid = options.showGrid !== false;
      const showTicks = options.showTicks !== false;
      const isAngularGraph = /(?:\\?(?:sin|cos|tan)\b|trigonom|degrees?)/i.test(
        [options.title, options.xLabel, options.yLabel].join(" ")
      );
      const axisY = Math.max(margin.top, Math.min(margin.top + plotHeight, toY(0)));
      const axisX = Math.max(margin.left, Math.min(margin.left + plotWidth, toX(0)));
      const angularTickLabelY = axisY + 17 <= margin.top + plotHeight - 2
        ? axisY + 17
        : axisY - 8;
      const axisMarkerId = "advancedAxisArrow" + (++noteVisualSvgSequence);
      svg.push('<defs><marker id="' + axisMarkerId + '" viewBox="0 0 10 10" refX="8.2" refY="5" markerWidth="3.2" markerHeight="3.2" orient="auto-start-reverse"><path d="M 1 1 L 9 5 L 1 9 z" fill="#111827" /></marker></defs>');
      const buildAxisTicks = (min, max, axisName) => {
        const explicitStep = Number(axisName === "x" ? options.xTickStep : options.yTickStep);
        let step = Number.isFinite(explicitStep) && explicitStep > 0 ? explicitStep : null;

        if (step === null && options.preferIntegerTicks) {
          const span = max - min;
          if (axisName === "x" && span >= 90 && span <= 720) {
            const degreeSteps = [15, 30, 45, 60, 90, 120, 180, 360];
            const target = span / 6;
            step = degreeSteps.find(value => value >= target) || 360;
          } else {
            step = Math.max(1, Math.ceil(span / 6));
          }
        }

        if (step === null) {
          return Array.from({ length: 7 }, (_, index) =>
            min + ((max - min) * index) / 6
          );
        }

        const ticks = [];
        const first = Math.ceil((min - 1e-10) / step) * step;
        for (let value = first, guard = 0; value <= max + 1e-10 && guard < 100; value += step, guard += 1) {
          ticks.push(Number(value.toFixed(10)));
        }
        return ticks;
      };

      const xTicks = buildAxisTicks(xMin, xMax, "x");
      const yTicks = buildAxisTicks(yMin, yMax, "y");

      xTicks.forEach(xValue => {
        const x = toX(xValue);
        if (showGrid) {
          svg.push('<line x1="' + x.toFixed(2) + '" y1="' + margin.top + '" x2="' + x.toFixed(2) + '" y2="' + (margin.top + plotHeight) + '" stroke="' + (minimalTheme ? "#d1d5db" : "#e2e8f0") + '" stroke-width=".75" vector-effect="non-scaling-stroke" />');
        }
        if (showTicks) {
          svg.push('<text x="' + x.toFixed(2) + '" y="' + (isAngularGraph ? angularTickLabelY.toFixed(2) : (margin.top + plotHeight + 19)) + '" text-anchor="middle" font-size="9.2" fill="#475569"' + (isAngularGraph ? ' style="paint-order:stroke;stroke:#fff;stroke-width:3px;stroke-linejoin:round"' : '') + '>' + escapeHtml(formatNoteGraphNumber(xValue) + (isAngularGraph ? "°" : "")) + '</text>');
        }
      });

      yTicks.forEach(yValue => {
        const y = toY(yValue);
        if (showGrid) {
          svg.push('<line x1="' + margin.left + '" y1="' + y.toFixed(2) + '" x2="' + (margin.left + plotWidth) + '" y2="' + y.toFixed(2) + '" stroke="' + (minimalTheme ? "#d1d5db" : "#e2e8f0") + '" stroke-width=".75" vector-effect="non-scaling-stroke" />');
        }
        if (showTicks) {
          svg.push('<text x="' + (margin.left - 9) + '" y="' + (y + 3.5).toFixed(2) + '" text-anchor="end" font-size="9.2" fill="#475569">' + escapeHtml(formatNoteGraphNumber(yValue)) + '</text>');
        }
      });

      svg.push('<line x1="' + margin.left + '" y1="' + axisY.toFixed(2) + '" x2="' + (margin.left + plotWidth) + '" y2="' + axisY.toFixed(2) + '" stroke="#111827" stroke-width="1.1" vector-effect="non-scaling-stroke"' + (isAngularGraph ? ' marker-end="url(#' + axisMarkerId + ')"' : ' marker-start="url(#' + axisMarkerId + ')" marker-end="url(#' + axisMarkerId + ')"') + ' />');
      svg.push('<line x1="' + axisX.toFixed(2) + '" y1="' + margin.top + '" x2="' + axisX.toFixed(2) + '" y2="' + (margin.top + plotHeight) + '" stroke="#111827" stroke-width="1.1" vector-effect="non-scaling-stroke"' + (isAngularGraph ? ' marker-start="url(#' + axisMarkerId + ')"' : ' marker-start="url(#' + axisMarkerId + ')" marker-end="url(#' + axisMarkerId + ')"') + ' />');

      (options.guides || []).forEach(guide => {
        if (![guide.x1, guide.y1, guide.x2, guide.y2].every(Number.isFinite)) return;
        const x1 = toX(guide.x1);
        const y1 = toY(guide.y1);
        const x2 = toX(guide.x2);
        const y2 = toY(guide.y2);
        svg.push('<line x1="' + x1.toFixed(2) + '" y1="' + y1.toFixed(2) + '" x2="' + x2.toFixed(2) + '" y2="' + y2.toFixed(2) + '" stroke="' + escapeHtml(minimalTheme ? "#4b5563" : (guide.colour || "#64748b")) + '" stroke-width="' + Number(guide.width || (minimalTheme ? 1 : 1.2)) + '" vector-effect="non-scaling-stroke" stroke-dasharray="' + escapeHtml(guide.dash || "6 5") + '" />');
        if (guide.label) {
          const isVertical = Math.abs(guide.x1 - guide.x2) < 1e-12;
          const labelX = isVertical ? x2 + 9 : x2 - 8;
          const labelY = isVertical ? (y1 + y2) / 2 - 7 : y2 - 8;
          svg.push('<text x="' + labelX.toFixed(2) + '" y="' + labelY.toFixed(2) + '" text-anchor="' + (isVertical ? "start" : "end") + '" font-size="10" font-weight="400" fill="#475569" style="paint-order:stroke;stroke:#fff;stroke-width:3.5px">' + escapeHtml(noteSvgLabel(guide.label)) + '</text>');
        }
      });

      const graphSeries = Array.isArray(options.series) && options.series.length
        ? options.series
        : [{ segments: options.segments || [], colour: options.colour || "#0b5fa5" }];

      graphSeries.forEach((series, seriesIndex) => {
        const seriesColour = minimalTheme
          ? ["#111827", "#4b5563", "#6b7280", "#374151"][seriesIndex % 4]
          : (series.colour || "#0b5fa5");
        const seriesMarkerId = "advancedCurveArrow" + (++noteVisualSvgSequence);
        svg.push('<defs><marker id="' + seriesMarkerId + '" viewBox="0 0 10 10" refX="8.2" refY="5" markerWidth="3.2" markerHeight="3.2" orient="auto-start-reverse"><path d="M 1 1 L 9 5 L 1 9 z" fill="' + escapeHtml(seriesColour) + '" /></marker></defs>');
        (series.segments || []).forEach(segment => {
          if (segment.length < 2) return;
          const path = segment.map((point, index) =>
            (index ? "L" : "M") + toX(point.x).toFixed(2) + " " + toY(point.y).toFixed(2)
          ).join(" ");
          svg.push('<path d="' + path + '" fill="none" stroke="' + escapeHtml(seriesColour) + '" stroke-width="' + Number(series.width || (minimalTheme ? 1.6 : 2.1)) + '" vector-effect="non-scaling-stroke" stroke-linejoin="round" stroke-linecap="round"' + (isAngularGraph ? '' : ' marker-start="url(#' + seriesMarkerId + ')" marker-end="url(#' + seriesMarkerId + ')"') + ' />');
        });
      });

      const occupiedPointLabels = [];
      const boxesOverlap = (left, right) => !(
        left.right + 4 < right.left ||
        left.left - 4 > right.right ||
        left.bottom + 3 < right.top ||
        left.top - 3 > right.bottom
      );

      (options.points || []).forEach(point => {
        if (point.x < xMin || point.x > xMax || point.y < yMin || point.y > yMax) return;
        const x = toX(point.x);
        const y = toY(point.y);
        if (!isAngularGraph) svg.push('<circle cx="' + x.toFixed(2) + '" cy="' + y.toFixed(2) + '" r="3.6" fill="#111827" stroke="#fff" stroke-width="1" />');
        if (point.label) {
          const labelText = noteSvgLabel(point.label);
          const labelWidth = Math.max(18, Math.min(170, labelText.length * 7.1));
          const labelHeight = 18;
          const buildCandidate = (labelX, labelY, anchor) => {
            const left = anchor === "end" ? labelX - labelWidth : (anchor === "middle" ? labelX - labelWidth / 2 : labelX);
            const right = anchor === "end" ? labelX : (anchor === "middle" ? labelX + labelWidth / 2 : labelX + labelWidth);
            return {
              x: labelX,
              y: labelY,
              anchor,
              box: { left, right, top: labelY - labelHeight + 2, bottom: labelY + 4 }
            };
          };
          const placementAliases = {
            right: "right", east: "right",
            left: "left", west: "left",
            top: "top", above: "top", up: "top",
            bottom: "bottom", below: "bottom", down: "bottom",
            "top-right": "top-right", tr: "top-right", ne: "top-right",
            "top-left": "top-left", tl: "top-left", nw: "top-left",
            "bottom-right": "bottom-right", br: "bottom-right", se: "bottom-right",
            "bottom-left": "bottom-left", bl: "bottom-left", sw: "bottom-left"
          };
          const requestedPlacement = placementAliases[String(point.position || "").toLowerCase()] || "";
          const candidateMap = {
            "top-right": buildCandidate(x + 14, y - 12, "start"),
            right: buildCandidate(x + 16, y + 4, "start"),
            "bottom-right": buildCandidate(x + 14, y + 18, "start"),
            top: buildCandidate(x, y - 12, "middle"),
            bottom: buildCandidate(x, y + 18, "middle"),
            "top-left": buildCandidate(x - 14, y - 12, "end"),
            left: buildCandidate(x - 16, y + 4, "end"),
            "bottom-left": buildCandidate(x - 14, y + 18, "end")
          };
          if (Number.isFinite(point.offsetX) || Number.isFinite(point.offsetY)) {
            const manualAnchor = requestedPlacement === "left" || requestedPlacement === "top-left" || requestedPlacement === "bottom-left"
              ? "end"
              : (requestedPlacement === "top" || requestedPlacement === "bottom" ? "middle" : "start");
            candidateMap.manual = buildCandidate(
              x + (Number.isFinite(point.offsetX) ? point.offsetX : 12),
              y + (Number.isFinite(point.offsetY) ? point.offsetY : -12),
              manualAnchor
            );
          }
          const candidateOrder = [];
          if (candidateMap.manual) candidateOrder.push("manual");
          if (requestedPlacement) candidateOrder.push(requestedPlacement);
          ["top-right", "top-left", "bottom-right", "bottom-left", "right", "left", "top", "bottom"].forEach(key => {
            if (!candidateOrder.includes(key)) candidateOrder.push(key);
          });
          const candidates = candidateOrder.map(key => candidateMap[key]).filter(Boolean);
          const insidePlot = candidate => candidate.box.left >= margin.left && candidate.box.right <= margin.left + plotWidth && candidate.box.top >= margin.top && candidate.box.bottom <= margin.top + plotHeight;
          const selected = candidates.find(candidate => insidePlot(candidate) && !occupiedPointLabels.some(box => boxesOverlap(candidate.box, box))) ||
            candidates.find(insidePlot) ||
            candidates[0];
          occupiedPointLabels.push(selected.box);
          svg.push('<text x="' + selected.x.toFixed(2) + '" y="' + selected.y.toFixed(2) + '" text-anchor="' + selected.anchor + '" font-size="11.5" font-weight="400" font-family="Times New Roman, Times, serif" fill="#111827" style="paint-order:stroke;stroke:#fff;stroke-width:4px;stroke-linejoin:round">' + escapeHtml(labelText) + '</text>');
        }
      });

      (options.labels || []).forEach(label => {
        if (!Number.isFinite(label.x) || !Number.isFinite(label.y)) return;
        if (label.x < xMin || label.x > xMax || label.y < yMin || label.y > yMax) return;
        const labelX = toX(label.x) + (Number.isFinite(label.dx) ? label.dx : 0);
        const labelY = toY(label.y) + (Number.isFinite(label.dy) ? label.dy : 0);
        const labelText = noteSvgLabel(label.text || "");
        const labelFontStyle = /^[a-z]$/i.test(labelText) ? ' font-style="italic"' : '';
        svg.push('<text x="' + labelX.toFixed(2) + '" y="' + labelY.toFixed(2) + '" text-anchor="' + escapeHtml(label.anchor || "middle") + '" font-size="11.5" font-weight="400" font-family="Times New Roman, Times, serif"' + labelFontStyle + ' fill="' + escapeHtml(minimalTheme ? "#111827" : (label.colour || "#111827")) + '" style="paint-order:stroke;stroke:#fff;stroke-width:4px;stroke-linejoin:round">' + escapeHtml(labelText) + '</text>');
      });

      if (options.showAxisLabels !== false) {
        const xAxisLabel = noteSvgLabel(options.xLabel || "");
        const yAxisLabel = noteSvgLabel(options.yLabel || "");
        if (isAngularGraph) {
          svg.push('<text x="' + (margin.left + plotWidth + 12).toFixed(2) + '" y="' + (axisY - 7).toFixed(2) + '" text-anchor="middle" font-size="13" font-weight="400" font-family="Times New Roman, Times, serif" font-style="italic" style="paint-order:stroke;stroke:#fff;stroke-width:3px;stroke-linejoin:round">x</text>');
          svg.push('<text x="' + (axisX + 10).toFixed(2) + '" y="' + (margin.top - 7) + '" text-anchor="middle" font-size="13" font-weight="400" font-family="Times New Roman, Times, serif" font-style="italic" style="paint-order:stroke;stroke:#fff;stroke-width:3px;stroke-linejoin:round">y</text>');
        } else {
          if (xAxisLabel) svg.push('<text x="' + (margin.left + plotWidth / 2).toFixed(2) + '" y="' + (height - 14) + '" text-anchor="middle" font-size="10" font-weight="400">' + escapeHtml(xAxisLabel) + '</text>');
          if (yAxisLabel) svg.push('<text x="18" y="' + (margin.top + plotHeight / 2).toFixed(2) + '" text-anchor="middle" font-size="10" font-weight="400" transform="rotate(-90 18 ' + (margin.top + plotHeight / 2).toFixed(2) + ')">' + escapeHtml(yAxisLabel) + '</text>');
        }
      }

      const title = String(options.title || "Graph").trim();
      return '<div class="noteVisualBlock noteGraphBlock' + (minimalTheme ? ' minimalDiagramTheme' : '') + '">' +
        (title ? '<div class="noteVisualTitle">' + renderNoteVisualTitle(title) + '</div>' : '') +
        '<div class="generatedNoteGraphWrap"><svg class="generatedNoteGraph" viewBox="0 0 ' + width + ' ' + height + '" role="img" aria-label="' + escapeHtml(title) + '">' + svg.join("") + '</svg></div></div>';
    }

    function renderFunctionGraphBlock(rawAttributes, bodyText){
      const attributes = readNoteVisualAttributes(rawAttributes);
      const minimalTheme = useMinimalAssessmentVisualTheme(attributes);
      const supportedTypes = ["linear", "quadratic", "cubic", "exponential", "hyperbola"];
      const defaultType = supportedTypes.includes(String(attributes.type || "quadratic").toLowerCase())
        ? String(attributes.type || "quadratic").toLowerCase()
        : "quadratic";
      const xMin = noteVisualNumber(attributes, "xmin", -5);
      const xMax = noteVisualNumber(attributes, "xmax", 5);
      const yMin = noteVisualNumber(attributes, "ymin", -6);
      const yMax = noteVisualNumber(attributes, "ymax", 10);
      if (!(xMax > xMin) || !(yMax > yMin)) return noteVisualError("The function graph needs xmin < xmax and ymin < ymax.");

      const lines = getNoteVisualLines(bodyText);
      const palette = ["#0b5fa5", "#7c3aed", "#059669", "#c2410c", "#be185d"];

      const buildSeries = (seriesType, seriesAttributes, seriesIndex, seriesLabel) => {
        const type = supportedTypes.includes(String(seriesType || "").toLowerCase())
          ? String(seriesType).toLowerCase()
          : defaultType;
        const a = noteVisualNumber(seriesAttributes, "a", 1);
        const b = noteVisualNumber(seriesAttributes, "b", type === "exponential" ? 2 : 0);
        const c = noteVisualNumber(seriesAttributes, "c", 0);
        const d = noteVisualNumber(seriesAttributes, "d", 0);
        const m = noteVisualNumber(seriesAttributes, "m", 1);
        const p = noteVisualNumber(seriesAttributes, "p", 0);
        const q = noteVisualNumber(seriesAttributes, "q", 0);
        const evaluate = x => {
          if (type === "linear") return m * x + c;
          if (type === "quadratic") return a * x * x + b * x + c;
          if (type === "cubic") return a * x * x * x + b * x * x + c * x + d;
          if (type === "exponential") return a * Math.pow(b, x) + q;
          if (type === "hyperbola") return a / (x - p) + q;
          return a * x * x + b * x + c;
        };
        const segments = [];
        let current = [];
        for (let index = 0; index <= 480; index += 1) {
          const x = xMin + ((xMax - xMin) * index) / 480;
          const y = evaluate(x);
          const nearBreak = type === "hyperbola" && Math.abs(x - p) < (xMax - xMin) / 420;
          if (!Number.isFinite(y) || y < yMin || y > yMax || nearBreak) {
            if (current.length > 1) segments.push(current);
            current = [];
          } else {
            current.push({ x, y });
          }
        }
        if (current.length > 1) segments.push(current);
        return {
          label: noteSvgLabel(seriesLabel || ""),
          type,
          segments,
          colour: String(seriesAttributes.color || seriesAttributes.colour || palette[seriesIndex % palette.length]),
          width: Math.max(0.8, Math.min(4, noteVisualNumber(seriesAttributes, "width", minimalTheme ? 1.6 : 2.1)))
        };
      };

      const series = [];
      lines.forEach(line => {
        const match = line.match(/^SERIES\s+([^|]+)\|\s*([^|]+)(?:\|(.*))?$/i);
        if (!match) return;
        const seriesAttributes = readNoteVisualAttributes(match[3] || "");
        series.push(buildSeries(match[2].trim(), seriesAttributes, series.length, match[1].trim()));
      });

      if (!series.length) {
        series.push(buildSeries(defaultType, attributes, 0, attributes.label || ""));
      }

      const guides = [];
      const labels = [];
      lines.forEach(line => {
        let match = line.match(/^HLINE\s+([^|]+)(?:\|\s*(.*))?$/i);
        if (match) {
          const y = parseNoteGraphNumber(match[1]);
          if (y !== null) guides.push({ x1: xMin, y1: y, x2: xMax, y2: y, label: noteSvgLabel(match[2] || ""), dash: "7 5", colour: "#64748b" });
          return;
        }
        match = line.match(/^VLINE\s+([^|]+)(?:\|\s*(.*))?$/i);
        if (match) {
          const x = parseNoteGraphNumber(match[1]);
          if (x !== null) guides.push({ x1: x, y1: yMin, x2: x, y2: yMax, label: noteSvgLabel(match[2] || ""), dash: "7 5", colour: "#64748b" });
          return;
        }
        match = line.match(/^SEGMENT\s+([^|]+)\|\s*([^|]+)\|\s*([^|]+)\|\s*([^|]+)(?:\|\s*(.*))?$/i);
        if (match) {
          const values = [match[1], match[2], match[3], match[4]].map(parseNoteGraphNumber);
          if (values.every(value => value !== null)) guides.push({ x1: values[0], y1: values[1], x2: values[2], y2: values[3], label: noteSvgLabel(match[5] || ""), dash: "5 4", colour: "#64748b" });
          return;
        }
        if (/^LABEL\s+/i.test(line)) {
          const raw = line.replace(/^LABEL\s+/i, "");
          const parts = raw.split("|").map(part => part.trim());
          const x = parseNoteGraphNumber(parts[0]);
          const y = parseNoteGraphNumber(parts[1]);
          if (x !== null && y !== null) {
            const anchorValue = String(parts[3] || "").trim().toLowerCase();
            const anchor = ["start", "middle", "end"].includes(anchorValue)
              ? anchorValue
              : (/^(left|west)$/i.test(anchorValue) ? "end" : (/^(right|east)$/i.test(anchorValue) ? "start" : "middle"));
            const dx = parts[4] !== undefined ? Number(parts[4]) : 0;
            const dy = parts[5] !== undefined ? Number(parts[5]) : 0;
            labels.push({
              x,
              y,
              text: noteSvgLabel(parts[2] || ""),
              colour: "#111827",
              anchor,
              dx: Number.isFinite(dx) ? dx : 0,
              dy: Number.isFinite(dy) ? dy : 0
            });
          }
          return;
        }
      });

      return renderAdvancedCartesianGraph({
        title: attributes.title || (defaultType.charAt(0).toUpperCase() + defaultType.slice(1) + " function"),
        xLabel: attributes.x || attributes.xlabel || "x",
        yLabel: attributes.y || attributes.ylabel || "y",
        xMin, xMax, yMin, yMax, series, guides, labels, minimalTheme,
        showAxisLabels: false,
        showGrid: false,
        showTicks: false,
        points: parseAdvancedGraphPoints(bodyText),
        colour: "#0b5fa5"
      });
    }

    function renderTrigGraphBlock(rawAttributes, bodyText){
      const attributes = readNoteVisualAttributes(rawAttributes);
      const minimalTheme = useMinimalAssessmentVisualTheme(attributes);
      const fn = ["sin", "cos", "tan"].includes(String(attributes.function || "sin").toLowerCase())
        ? String(attributes.function || "sin").toLowerCase()
        : "sin";
      const amplitude = noteVisualNumber(attributes, "amplitude", 1);
      const period = noteVisualNumber(attributes, "period", 360);
      const shift = noteVisualNumber(attributes, "shift", 0);
      const vertical = noteVisualNumber(attributes, "vertical", 0);
      const xMin = noteVisualNumber(attributes, "xmin", 0);
      const xMax = noteVisualNumber(attributes, "xmax", 360);
      const yMin = noteVisualNumber(attributes, "ymin", -2);
      const yMax = noteVisualNumber(attributes, "ymax", 2);
      const xTickStep = noteVisualNumber(attributes, "xstep", noteVisualNumber(attributes, "xtick", null));
      const yTickStep = noteVisualNumber(attributes, "ystep", noteVisualNumber(attributes, "ytick", null));
      if (!(xMax > xMin) || !(yMax > yMin) || Math.abs(period) < 1e-12) return noteVisualError("The trigonometry graph needs valid axis ranges and a non-zero period.");
      const trig = fn === "cos" ? Math.cos : (fn === "tan" ? Math.tan : Math.sin);
      const segments = [];
      let current = [];
      for (let index = 0; index <= 720; index += 1) {
        const x = xMin + ((xMax - xMin) * index) / 720;
        const angle = 2 * Math.PI * (x - shift) / period;
        const rawY = amplitude * trig(angle) + vertical;
        const nearTanBreak = fn === "tan" && Math.abs(Math.cos(angle)) < 0.025;
        if (!Number.isFinite(rawY) || nearTanBreak || rawY < yMin || rawY > yMax) {
          if (current.length > 1) segments.push(current);
          current = [];
        } else {
          current.push({ x, y: rawY });
        }
      }
      if (current.length > 1) segments.push(current);
      return renderAdvancedCartesianGraph({
        title: attributes.title || (fn + " graph"),
        xLabel: attributes.x || attributes.xlabel || "Angle (degrees)",
        yLabel: attributes.y || attributes.ylabel || "y",
        xMin, xMax, yMin, yMax, segments, minimalTheme,
        showAxisLabels: true,
        showGrid: true,
        showTicks: true,
        preferIntegerTicks: true,
        xTickStep,
        yTickStep,
        points: parseAdvancedGraphPoints(bodyText),
        colour: "#7c3aed"
      });
    }

    function parseKeyValueVisualBlock(bodyText){
      const values = Object.create(null);
      getNoteVisualLines(bodyText).forEach(line => {
        const divider = line.indexOf("|");
        if (divider < 0) return;
        const key = line.slice(0, divider).trim().toUpperCase();
        const value = noteSvgLabel(line.slice(divider + 1));
        if (key) values[key] = value;
      });
      return values;
    }

    function renderVennBlock(rawAttributes, bodyText){
      const attributes = readNoteVisualAttributes(rawAttributes);
      const minimalTheme = useMinimalAssessmentVisualTheme(attributes);
      const sets = String(attributes.sets || "2") === "3" ? 3 : 2;
      const values = parseKeyValueVisualBlock(bodyText);
      const title = String(attributes.title || (sets + "-set Venn diagram"));
      const svg = [];
      const addText = (x, y, value, size) => {
        if (value === undefined || value === "") return;
        svg.push('<text x="' + x + '" y="' + y + '" text-anchor="middle" font-size="' + (size || 15) + '" font-weight="400" fill="#111827" style="paint-order:stroke;stroke:#fff;stroke-width:4px">' + escapeHtml(value) + '</text>');
      };
      svg.push('<rect x="42" y="35" width="676" height="350" rx="0" ry="0" style="rx:0;ry:0" fill="' + (minimalTheme ? "#fff" : "#f8fbff") + '" stroke="' + (minimalTheme ? "#374151" : "#64748b") + '" stroke-width="2" stroke-linejoin="miter" />');
      svg.push('<text x="58" y="60" font-size="15" font-weight="400" fill="#334155">U</text>');
      if (sets === 2) {
        svg.push('<circle cx="310" cy="210" r="125" fill="' + (minimalTheme ? "none" : "#60a5fa") + '" fill-opacity=".2" stroke="' + (minimalTheme ? "#111827" : "#2563eb") + '" stroke-width="' + (minimalTheme ? 2.2 : 3) + '" />');
        svg.push('<circle cx="450" cy="210" r="125" fill="' + (minimalTheme ? "none" : "#f59e0b") + '" fill-opacity=".2" stroke="' + (minimalTheme ? "#374151" : "#d97706") + '" stroke-width="' + (minimalTheme ? 2.2 : 3) + '" />');
        addText(260, 72, values.A_LABEL || "A", 15);
        addText(500, 72, values.B_LABEL || "B", 15);
        addText(260, 216, values.A_ONLY, 18);
        addText(380, 216, values.INTERSECTION || values.AB, 18);
        addText(500, 216, values.B_ONLY, 18);
        addText(655, 345, values.OUTSIDE, 18);
      } else {
        svg.push('<circle cx="318" cy="150" r="102" fill="' + (minimalTheme ? "none" : "#60a5fa") + '" fill-opacity=".18" stroke="' + (minimalTheme ? "#111827" : "#2563eb") + '" stroke-width="' + (minimalTheme ? 2.2 : 3) + '" />');
        svg.push('<circle cx="442" cy="150" r="102" fill="' + (minimalTheme ? "none" : "#f59e0b") + '" fill-opacity=".18" stroke="' + (minimalTheme ? "#374151" : "#d97706") + '" stroke-width="' + (minimalTheme ? 2.2 : 3) + '" />');
        svg.push('<circle cx="380" cy="258" r="102" fill="' + (minimalTheme ? "none" : "#34d399") + '" fill-opacity=".18" stroke="' + (minimalTheme ? "#6b7280" : "#059669") + '" stroke-width="' + (minimalTheme ? 2.2 : 3) + '" />');
        addText(255, 62, values.A_LABEL || "A", 15);
        addText(505, 62, values.B_LABEL || "B", 15);
        addText(380, 332, values.C_LABEL || "C", 15);
        addText(278, 160, values.A_ONLY, 17);
        addText(482, 160, values.B_ONLY, 17);
        addText(380, 288, values.C_ONLY, 17);
        addText(380, 142, values.AB_ONLY, 17);
        addText(320, 235, values.AC_ONLY, 17);
        addText(440, 235, values.BC_ONLY, 17);
        addText(380, 215, values.ABC, 17);
        addText(655, 345, values.OUTSIDE, 17);
      }
      return '<div class="noteVisualBlock' + (minimalTheme ? ' minimalDiagramTheme' : '') + '"><div class="noteVisualTitle">' + renderNoteVisualTitle(title) + '</div><div class="generatedNoteGraphWrap"><svg class="generatedNoteDiagram" viewBox="0 0 760 420" role="img" aria-label="' + escapeHtml(title) + '">' + svg.join("") + '</svg></div></div>';
    }

    function renderTreeBlock(rawAttributes, bodyText){
      const attributes = readNoteVisualAttributes(rawAttributes);
      const minimalTheme = useMinimalAssessmentVisualTheme(attributes);
      const title = String(attributes.title || "Tree diagram");
      const edges = [];
      getNoteVisualLines(bodyText).forEach(line => {
        const match = line.match(/^(.*?)\s*(?:->|→)\s*(.*?)\s*\|\s*(.*)$/);
        if (!match || edges.length >= 30) return;
        edges.push({ from: noteSvgLabel(match[1]), to: noteSvgLabel(match[2]), label: noteSvgLabel(match[3]) });
      });
      if (!edges.length) return noteVisualError("Add tree branches as: Start -> Outcome | probability.");
      const sources = new Set(edges.map(edge => edge.from));
      const targets = new Set(edges.map(edge => edge.to));
      const rootLabel = [...sources].find(label => !targets.has(label)) || edges[0].from;
      let leafIndex = 0;
      let maxDepth = 0;
      let nodeCount = 0;
      const build = (label, depth, trail) => {
        if (++nodeCount > 300) throw new Error("Tree diagram exceeds the PDF size limit.");
        maxDepth = Math.max(maxDepth, depth);
        const outgoing = depth >= 6 || trail.has(label) ? [] : edges.filter(edge => edge.from === label);
        const node = { label, depth, children: [], y: 0 };
        const nextTrail = new Set(trail);
        nextTrail.add(label);
        outgoing.forEach(edge => node.children.push({ edge, node: build(edge.to, depth + 1, nextTrail) }));
        if (!node.children.length) node.y = leafIndex++;
        return node;
      };
      const root = build(rootLabel, 0, new Set());
      const height = Math.max(360, leafIndex * 76 + 80);
      const yForLeaf = index => leafIndex <= 1 ? height / 2 : 50 + index * ((height - 100) / (leafIndex - 1));
      const position = node => {
        if (!node.children.length) node.py = yForLeaf(node.y);
        else {
          node.children.forEach(child => position(child.node));
          node.py = node.children.reduce((sum, child) => sum + child.node.py, 0) / node.children.length;
        }
        node.px = 75 + node.depth * (620 / Math.max(1, maxDepth));
      };
      position(root);
      const svg = [];
      const draw = node => {
        node.children.forEach(child => {
          const target = child.node;
          svg.push('<line x1="' + node.px.toFixed(2) + '" y1="' + node.py.toFixed(2) + '" x2="' + target.px.toFixed(2) + '" y2="' + target.py.toFixed(2) + '" stroke="#334155" stroke-width="2.2" />');
          const midX = (node.px + target.px) / 2;
          const midY = (node.py + target.py) / 2 - 7;
          svg.push('<text x="' + midX.toFixed(2) + '" y="' + midY.toFixed(2) + '" text-anchor="middle" font-size="13" font-weight="400" fill="' + (minimalTheme ? "#111827" : "#7c3aed") + '" style="paint-order:stroke;stroke:#fff;stroke-width:5px">' + escapeHtml(child.edge.label) + '</text>');
          draw(target);
        });
        svg.push('<circle cx="' + node.px.toFixed(2) + '" cy="' + node.py.toFixed(2) + '" r="5" fill="' + (minimalTheme ? "#111827" : "#0b5fa5") + '" />');
        svg.push('<text x="' + node.px.toFixed(2) + '" y="' + (node.py - 12).toFixed(2) + '" text-anchor="middle" font-size="12" font-weight="400" fill="#111827" style="paint-order:stroke;stroke:#fff;stroke-width:5px">' + escapeHtml(node.label) + '</text>');
      };
      draw(root);
      return '<div class="noteVisualBlock' + (minimalTheme ? ' minimalDiagramTheme' : '') + '"><div class="noteVisualTitle">' + renderNoteVisualTitle(title) + '</div><div class="generatedNoteGraphWrap"><svg class="generatedNoteDiagram" viewBox="0 0 760 ' + height + '" role="img" aria-label="' + escapeHtml(title) + '">' + svg.join("") + '</svg></div></div>';
    }

    function renderCircleBlock(rawAttributes, bodyText){
      const attributes = readNoteVisualAttributes(rawAttributes);
      const minimalTheme = useMinimalAssessmentVisualTheme(attributes);
      const title = String(attributes.title || "Circle geometry");
      const centreLabel = noteSvgLabel(attributes.center || "O");
      const cx = 380;
      const cy = 220;
      const radius = Math.max(70, Math.min(170, noteVisualNumber(attributes, "radius", 145)));
      const lines = getNoteVisualLines(bodyText);
      const points = Object.create(null);
      lines.forEach(line => {
        const parts = line.split("|").map(part => part.trim());
        const match = parts[0].match(/^POINT\s+(.+)$/i);
        const angle = parts.length > 1 ? parseNoteGraphNumber(parts[1]) : null;
        if (!match || angle === null) return;
        const key = noteSvgLabel(match[1]);
        const radians = angle * Math.PI / 180;
        points[key] = { x: cx + radius * Math.cos(radians), y: cy - radius * Math.sin(radians), angle };
      });
      if (Object.keys(points).length < 2) return noteVisualError("A circle diagram needs at least two POINT rows, for example POINT A | 30.");
      const svg = [];
      svg.push('<circle cx="' + cx + '" cy="' + cy + '" r="' + radius + '" fill="' + (minimalTheme ? "#fff" : "#eff6ff") + '" stroke="#0f172a" stroke-width="' + (minimalTheme ? 2.3 : 3) + '" />');
      svg.push('<circle cx="' + cx + '" cy="' + cy + '" r="4" fill="#0f172a" /><text x="' + (cx + 9) + '" y="' + (cy - 8) + '" font-size="14" font-weight="400">' + escapeHtml(centreLabel) + '</text>');
      const getPoint = name => points[noteSvgLabel(name)];
      const lineBetween = (left, right, colour, width, dash) => {
        if (!left || !right) return;
        svg.push('<line x1="' + left.x.toFixed(2) + '" y1="' + left.y.toFixed(2) + '" x2="' + right.x.toFixed(2) + '" y2="' + right.y.toFixed(2) + '" stroke="' + colour + '" stroke-width="' + width + '"' + (dash ? ' stroke-dasharray="' + dash + '"' : '') + ' />');
      };
      lines.forEach(line => {
        const parts = line.split("|").map(part => part.trim());
        const commandParts = parts[0].split(/\s+/);
        const command = String(commandParts.shift() || "").toUpperCase();
        if (command === "POINT") return;
        if (["CHORD", "LINE", "DIAMETER"].includes(command)) {
          lineBetween(getPoint(commandParts.join(" ")), getPoint(parts[1]), minimalTheme ? (command === "DIAMETER" ? "#111827" : "#374151") : (command === "DIAMETER" ? "#7c3aed" : "#0b5fa5"), command === "DIAMETER" ? 3 : 2.4, "");
        } else if (command === "RADIUS") {
          lineBetween({ x: cx, y: cy }, getPoint(commandParts.join(" ")), minimalTheme ? "#4b5563" : "#059669", 2.5, "6 4");
        } else if (command === "TANGENT") {
          const point = getPoint(commandParts.join(" "));
          if (!point) return;
          const dx = point.x - cx;
          const dy = point.y - cy;
          const length = 100;
          const norm = Math.hypot(dx, dy) || 1;
          const tx = -dy / norm;
          const ty = dx / norm;
          lineBetween({ x: point.x - tx * length, y: point.y - ty * length }, { x: point.x + tx * length, y: point.y + ty * length }, minimalTheme ? "#111827" : "#dc2626", 2.6, "");
        } else if (command === "ANGLE") {
          const first = getPoint(commandParts.join(" ")) || (noteSvgLabel(commandParts.join(" ")) === centreLabel ? { x: cx, y: cy } : null);
          const vertexName = noteSvgLabel(parts[1]);
          const vertex = getPoint(parts[1]) || (vertexName === centreLabel ? { x: cx, y: cy } : null);
          const second = getPoint(parts[2]) || (noteSvgLabel(parts[2]) === centreLabel ? { x: cx, y: cy } : null);
          if (!first || !vertex || !second) return;
          let a1 = Math.atan2(first.y - vertex.y, first.x - vertex.x);
          let a2 = Math.atan2(second.y - vertex.y, second.x - vertex.x);
          let delta = a2 - a1;
          while (delta > Math.PI) delta -= 2 * Math.PI;
          while (delta < -Math.PI) delta += 2 * Math.PI;
          const arcRadius = 30;
          const start = { x: vertex.x + arcRadius * Math.cos(a1), y: vertex.y + arcRadius * Math.sin(a1) };
          const end = { x: vertex.x + arcRadius * Math.cos(a1 + delta), y: vertex.y + arcRadius * Math.sin(a1 + delta) };
          svg.push('<path d="M ' + start.x.toFixed(2) + ' ' + start.y.toFixed(2) + ' A ' + arcRadius + ' ' + arcRadius + ' 0 0 ' + (delta >= 0 ? 1 : 0) + ' ' + end.x.toFixed(2) + ' ' + end.y.toFixed(2) + '" fill="none" stroke="' + (minimalTheme ? "#111827" : "#c2410c") + '" stroke-width="2.5" />');
          const middle = a1 + delta / 2;
          svg.push('<text x="' + (vertex.x + 51 * Math.cos(middle)).toFixed(2) + '" y="' + (vertex.y + 51 * Math.sin(middle) + 4).toFixed(2) + '" text-anchor="middle" font-size="14" font-weight="400" fill="' + (minimalTheme ? "#111827" : "#9a3412") + '" style="paint-order:stroke;stroke:#fff;stroke-width:4px">' + escapeHtml(noteSvgLabel(parts[3] || "")) + '</text>');
        } else if (command === "ARC") {
          const first = getPoint(commandParts.join(" "));
          const second = getPoint(parts[1]);
          if (!first || !second) return;
          const a1 = Math.atan2(first.y - cy, first.x - cx);
          let delta = Math.atan2(second.y - cy, second.x - cx) - a1;
          while (delta > Math.PI) delta -= 2 * Math.PI;
          while (delta < -Math.PI) delta += 2 * Math.PI;
          svg.push('<path d="M ' + first.x.toFixed(2) + ' ' + first.y.toFixed(2) + ' A ' + radius + ' ' + radius + ' 0 0 ' + (delta >= 0 ? 1 : 0) + ' ' + second.x.toFixed(2) + ' ' + second.y.toFixed(2) + '" fill="none" stroke="' + (minimalTheme ? "#4b5563" : "#f59e0b") + '" stroke-width="' + (minimalTheme ? 3 : 6) + '" />');
          const middle = a1 + delta / 2;
          svg.push('<text x="' + (cx + (radius + 23) * Math.cos(middle)).toFixed(2) + '" y="' + (cy + (radius + 23) * Math.sin(middle) + 4).toFixed(2) + '" text-anchor="middle" font-size="14" font-weight="400" fill="' + (minimalTheme ? "#111827" : "#92400e") + '">' + escapeHtml(noteSvgLabel(parts[2] || "")) + '</text>');
        } else if (command === "SEGMENT_LABEL") {
          const first = getPoint(commandParts.join(" "));
          const second = getPoint(parts[1]);
          if (!first || !second) return;
          svg.push('<text x="' + ((first.x + second.x) / 2).toFixed(2) + '" y="' + (((first.y + second.y) / 2) - 9).toFixed(2) + '" text-anchor="middle" font-size="14" font-weight="400" fill="' + (minimalTheme ? "#111827" : "#0b5fa5") + '" style="paint-order:stroke;stroke:#fff;stroke-width:4px">' + escapeHtml(noteSvgLabel(parts[2] || "")) + '</text>');
        }
      });
      Object.entries(points).forEach(([label, point]) => {
        const dx = point.x - cx;
        const dy = point.y - cy;
        const norm = Math.hypot(dx, dy) || 1;
        svg.push('<circle cx="' + point.x.toFixed(2) + '" cy="' + point.y.toFixed(2) + '" r="5" fill="#0f172a" />');
        svg.push('<text x="' + (point.x + dx / norm * 18).toFixed(2) + '" y="' + (point.y + dy / norm * 18 + 5).toFixed(2) + '" text-anchor="middle" font-size="14" font-weight="400" style="paint-order:stroke;stroke:#fff;stroke-width:4px">' + escapeHtml(label) + '</text>');
      });
      return '<div class="noteVisualBlock' + (minimalTheme ? ' minimalDiagramTheme' : '') + '"><div class="noteVisualTitle">' + renderNoteVisualTitle(title) + '</div><div class="generatedNoteGraphWrap"><svg class="generatedNoteDiagram" viewBox="0 0 760 440" role="img" aria-label="' + escapeHtml(title) + '">' + svg.join("") + '</svg></div></div>';
    }

    function renderGeometryBlock(rawAttributes, bodyText){
      const attributes = readNoteVisualAttributes(rawAttributes);
      const minimalTheme = useMinimalAssessmentVisualTheme(attributes);
      const requestedTitle = Object.prototype.hasOwnProperty.call(attributes, "title")
        ? String(attributes.title || "").trim()
        : "Geometry diagram";
      const showTitle = !/^(?:0|false|no|off|hide|none)$/i.test(
        String(attributes.show_title ?? attributes.showtitle ?? "true").trim()
      );
      const title = showTitle ? requestedTitle : "";
      const accessibleTitle = requestedTitle || "Geometry diagram";
      const width = 760;
      const requestedHeight = parseNoteGraphNumber(attributes.height);
      const height = requestedHeight === null
        ? 500
        : Math.max(360, Math.min(680, requestedHeight));
      const margin = { left: 38, right: 38, top: 30, bottom: 34 };
      const plotWidth = width - margin.left - margin.right;
      const plotHeight = height - margin.top - margin.bottom;
      const xMin = noteVisualNumber(attributes, "xmin", -10);
      const xMax = noteVisualNumber(attributes, "xmax", 10);
      const yMin = noteVisualNumber(attributes, "ymin", -7);
      const yMax = noteVisualNumber(attributes, "ymax", 9);
      if (!(xMax > xMin) || !(yMax > yMin)) {
        return noteVisualError("The geometry diagram needs xmin < xmax and ymin < ymax.");
      }

      const showAxes = /^(?:1|true|yes|on)$/i.test(String(attributes.axes || "false"));
      const showAxisLabels = /^(?:1|true|yes|on)$/i.test(String(attributes.axis_labels || attributes.axislabels || "false"));
      const worldWidth = xMax - xMin;
      const worldHeight = yMax - yMin;
      const scale = Math.min(plotWidth / worldWidth, plotHeight / worldHeight);
      const usedWidth = worldWidth * scale;
      const usedHeight = worldHeight * scale;
      const offsetX = margin.left + (plotWidth - usedWidth) / 2;
      const offsetY = margin.top + (plotHeight - usedHeight) / 2;
      const toX = value => offsetX + (Number(value) - xMin) * scale;
      const toY = value => offsetY + (yMax - Number(value)) * scale;
      const points = Object.create(null);
      const commands = [];

      getNoteVisualLines(bodyText).forEach(line => {
        const parts = line.split("|").map(part => String(part || "").trim());
        const commandParts = String(parts.shift() || "").split(/\s+/).filter(Boolean);
        const command = String(commandParts.shift() || "").toUpperCase();
        const subject = noteSvgLabel(commandParts.join(" "));

        if (["POINT", "COORD_POINT"].includes(command)) {
          const x = parseNoteGraphNumber(parts[0]);
          const y = parseNoteGraphNumber(parts[1]);
          if (!subject || x === null || y === null) return;
          const coordinateLabel = subject + "(" + Number(x.toFixed(3)) + "; " + Number(y.toFixed(3)) + ")";
          const rawLabel = noteSvgLabel(parts[2] || (command === "COORD_POINT" ? coordinateLabel : subject));
          const parsedDx = parseNoteGraphNumber(parts[3]);
          const parsedDy = parseNoteGraphNumber(parts[4]);
          points[subject] = {
            name: subject,
            x,
            y,
            label: /^(?:none|hide|no-label|nolabel)$/i.test(rawLabel) ? "" : rawLabel,
            dx: parsedDx ?? 8,
            dy: parsedDy ?? -8,
            autoLabel: parsedDx === null && parsedDy === null,
            showDot: !/^(?:0|false|no|off|nodot|no-dot)$/i.test(String(parts[5] || ""))
          };
          return;
        }

        if (command) commands.push({ command, subject, parts });
      });

      if (!Object.keys(points).length) {
        return noteVisualError("Add geometry points as: POINT A | x | y | label | label dx | label dy, or COORD_POINT A | x | y.");
      }

      /* A right-angle square is the complete marker for its 90-degree wedge.
       * If an uploaded diagram also includes a normal angle command for the
       * same named rays, suppress that duplicate arc and label. */
      const geometryAngleCommandKey = item => {
        const vertexName = noteSvgLabel(item.parts[0] || "");
        const rayNames = [
          noteSvgLabel(item.subject || ""),
          noteSvgLabel(item.parts[1] || "")
        ].sort();
        return vertexName && rayNames[0] && rayNames[1]
          ? vertexName + "|" + rayNames.join("|")
          : "";
      };
      const rightAngleCommandKeys = new Set(
        commands
          .filter(item => item.command === "RIGHT_ANGLE")
          .map(geometryAngleCommandKey)
          .filter(Boolean)
      );
      const isDuplicateRightAngleCommand = item =>
        item.command !== "REFLEX_ANGLE" && rightAngleCommandKeys.has(geometryAngleCommandKey(item));

      /* A true central intersection needs angle annotations on four distinct
         rays. Two adjacent angles at an ordinary polygon corner must not turn
         that corner into a centre point. */
      const angleVertexUseCounts = new Map();
      const angleVertexRayNames = new Map();
      commands
        .filter(item =>
          ["ANGLE", "ARC", "ANGLE_ARROW", "REFLEX_ANGLE"].includes(item.command) &&
          !isDuplicateRightAngleCommand(item)
        )
        .forEach(item => {
          const vertexName = noteSvgLabel(item.parts[0] || "");
          if (!vertexName) return;
          angleVertexUseCounts.set(vertexName, (angleVertexUseCounts.get(vertexName) || 0) + 1);
          if (!angleVertexRayNames.has(vertexName)) angleVertexRayNames.set(vertexName, new Set());
          const rays = angleVertexRayNames.get(vertexName);
          const firstRay = noteSvgLabel(item.subject || "");
          const secondRay = noteSvgLabel(item.parts[1] || "");
          if (firstRay) rays.add(firstRay);
          if (secondRay) rays.add(secondRay);
        });
      const centralAngleVertexNames = new Set(
        [...angleVertexUseCounts.entries()]
          .filter(([name, count]) => count >= 2 && (angleVertexRayNames.get(name)?.size || 0) >= 4)
          .map(([name]) => name)
      );

      /* Keep constructed intersection points on the lines they describe.
       * Authors may supply an approximate POINT for an angle vertex such as U.
       * When the angle's two rays correspond to two drawn straight primitives,
       * use their exact crossing for the vertex, its arcs and its label. */
      const straightCommandNames = new Set([
        "SEGMENT", "CHORD", "DIAMETER", "RADIUS", "DASHED", "ARROW", "RAY", "LINE", "TANGENT"
      ]);
      const straightPrimitives = commands
        .filter(item => straightCommandNames.has(item.command))
        .map(item => {
          const firstName = noteSvgLabel(item.subject || "");
          const secondName = noteSvgLabel(item.parts[0] || "");
          const first = points[firstName];
          const second = points[secondName];
          if (!first || !second || (first.x === second.x && first.y === second.y)) return null;
          return {
            command:item.command,
            firstName,
            secondName,
            first:{ x:first.x, y:first.y },
            second:{ x:second.x, y:second.y }
          };
        })
        .filter(Boolean);
      const lineTolerance = Math.max(worldWidth, worldHeight) * .008;
      const maximumIntersectionSnap = Math.max(worldWidth, worldHeight) * .22;
      const primitiveContainsPoint = (primitive, pointName) => {
        if (primitive.firstName === pointName || primitive.secondName === pointName) return true;
        const point = points[pointName];
        if (!point) return false;
        const dx = primitive.second.x - primitive.first.x;
        const dy = primitive.second.y - primitive.first.y;
        const lengthSquared = dx * dx + dy * dy || 1;
        const ratio = ((point.x - primitive.first.x) * dx + (point.y - primitive.first.y) * dy) / lengthSquared;
        const projected = { x:primitive.first.x + ratio * dx, y:primitive.first.y + ratio * dy };
        const distance = Math.hypot(point.x - projected.x, point.y - projected.y);
        if (distance > lineTolerance) return false;
        if (["LINE", "TANGENT"].includes(primitive.command)) return true;
        if (primitive.command === "RAY") return ratio >= -.02;
        return ratio >= -.02 && ratio <= 1.02;
      };
      const primitiveAllowsRatio = (primitive, ratio) => {
        if (["LINE", "TANGENT"].includes(primitive.command)) return true;
        if (primitive.command === "RAY") return ratio >= -.02;
        return ratio >= -.02 && ratio <= 1.02;
      };
      const primitiveIntersection = (firstPrimitive, secondPrimitive) => {
        const p = firstPrimitive.first;
        const q = secondPrimitive.first;
        const r = {
          x:firstPrimitive.second.x - firstPrimitive.first.x,
          y:firstPrimitive.second.y - firstPrimitive.first.y
        };
        const s = {
          x:secondPrimitive.second.x - secondPrimitive.first.x,
          y:secondPrimitive.second.y - secondPrimitive.first.y
        };
        const denominator = r.x * s.y - r.y * s.x;
        if (Math.abs(denominator) < 1e-9) return null;
        const qMinusP = { x:q.x - p.x, y:q.y - p.y };
        const firstRatio = (qMinusP.x * s.y - qMinusP.y * s.x) / denominator;
        const secondRatio = (qMinusP.x * r.y - qMinusP.y * r.x) / denominator;
        if (!primitiveAllowsRatio(firstPrimitive, firstRatio) || !primitiveAllowsRatio(secondPrimitive, secondRatio)) return null;
        return { x:p.x + firstRatio * r.x, y:p.y + firstRatio * r.y };
      };

      commands
        .filter(item =>
          ["ANGLE", "ARC", "ANGLE_ARROW", "REFLEX_ANGLE"].includes(item.command) &&
          !isDuplicateRightAngleCommand(item)
        )
        .forEach(item => {
          const firstName = noteSvgLabel(item.subject || "");
          const vertexName = noteSvgLabel(item.parts[0] || "");
          const secondName = noteSvgLabel(item.parts[1] || "");
          const vertex = points[vertexName];
          if (!vertex || !firstName || !secondName) return;
          const firstPrimitives = straightPrimitives.filter(primitive => primitiveContainsPoint(primitive, firstName));
          const secondPrimitives = straightPrimitives.filter(primitive => primitiveContainsPoint(primitive, secondName));
          let best = null;
          firstPrimitives.forEach(firstPrimitive => {
            secondPrimitives.forEach(secondPrimitive => {
              if (firstPrimitive === secondPrimitive) return;
              const intersection = primitiveIntersection(firstPrimitive, secondPrimitive);
              if (!intersection) return;
              const distance = Math.hypot(intersection.x - vertex.x, intersection.y - vertex.y);
              if (distance <= maximumIntersectionSnap && (!best || distance < best.distance)) {
                best = { ...intersection, distance };
              }
            });
          });
          if (best && best.distance > lineTolerance) {
            vertex.x = best.x;
            vertex.y = best.y;
          }
        });

      const useMobileGeometryView = typeof window !== "undefined" &&
        typeof window.matchMedia === "function" && window.matchMedia("(max-width:700px)").matches;
      const pointCanvasValues = Object.values(points).map(point => ({ x:toX(point.x), y:toY(point.y) }));
      const pointContentWidth = pointCanvasValues.length
        ? Math.max(...pointCanvasValues.map(point => point.x)) - Math.min(...pointCanvasValues.map(point => point.x))
        : usedWidth;
      const estimatedMobileWidth = Math.min(width, Math.max(340, pointContentWidth + 68));
      const responsiveGeometryTextSize = useMobileGeometryView
        ? Math.max(16, Math.min(32, estimatedMobileWidth * 14 / 300))
        : 13;
      const estimatedGeometryCharacterWidth = responsiveGeometryTextSize * .58;
      const estimateGeometryTextWidth = value => Array.from(String(value || "")).reduce((total, character) => {
        if (/\s/.test(character)) return total + responsiveGeometryTextSize * .28;
        if (/[1ilI|]/.test(character)) return total + responsiveGeometryTextSize * .34;
        if (/[mwMW]/.test(character)) return total + responsiveGeometryTextSize * .82;
        if (/[°′″]/.test(character)) return total + responsiveGeometryTextSize * .38;
        if (/[+−=<>-]/.test(character)) return total + responsiveGeometryTextSize * .56;
        return total + responsiveGeometryTextSize * .52;
      }, 0);
      const centralAngleMaximumTextWidth = new Map();
      commands
        .filter(item =>
          ["ANGLE", "ARC", "ANGLE_ARROW", "REFLEX_ANGLE"].includes(item.command) &&
          !isDuplicateRightAngleCommand(item)
        )
        .forEach(item => {
          const vertexName = noteSvgLabel(item.parts[0] || "");
          if (!centralAngleVertexNames.has(vertexName)) return;
          const angleLabel = noteSvgLabel(item.parts[2] || "");
          const angleTextWidth = Math.max(
            20,
            estimateGeometryTextWidth(angleLabel)
          );
          centralAngleMaximumTextWidth.set(
            vertexName,
            Math.max(centralAngleMaximumTextWidth.get(vertexName) || 0, angleTextWidth)
          );
        });

      const svg = [];
      const axisMarkerId = "geometryAxisArrow" + (++noteVisualSvgSequence);
      const lineMarkerId = "geometryLineArrow" + (++noteVisualSvgSequence);
      const stroke = minimalTheme ? "#111827" : "#1f2937";
      svg.push(
        '<defs>' +
          '<marker id="' + axisMarkerId + '" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="2.35" markerHeight="2.35" orient="auto"><path d="M 1 1 L 9 5 L 1 9 z" fill="#111827" /></marker>' +
          '<marker id="' + lineMarkerId + '" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="2.4" markerHeight="2.4" orient="auto"><path d="M 1 1 L 9 5 L 1 9 z" fill="' + stroke + '" /></marker>' +
        '</defs>'
      );
      svg.push('<g font-family="Times New Roman, Times, serif" fill="#111827">');

      const pointFor = rawName => points[noteSvgLabel(rawName || "")];
      const canvasPoint = point => point ? { x: toX(point.x), y: toY(point.y) } : null;
      const addText = (x, y, text, anchor, size, options) => {
        const value = noteSvgLabel(text || "");
        if (!value) return;
        const safeAnchor = ["start", "middle", "end"].includes(anchor) ? anchor : "middle";
        const settings = options || {};
        const requestedSize = Number(size || 13);
        const effectiveSize = useMobileGeometryView
          ? Math.max(requestedSize, responsiveGeometryTextSize)
          : requestedSize;
        svg.push(
          '<text x="' + Number(x).toFixed(2) + '" y="' + Number(y).toFixed(2) +
          '" text-anchor="' + safeAnchor + '" font-size="' + effectiveSize.toFixed(2) +
          '" font-weight="400" font-style="' + (settings.italic ? "italic" : "normal") + '" fill="#111827" style="paint-order:stroke;stroke:#fff;stroke-width:2.2px;stroke-linejoin:round">' +
          escapeHtml(value) + '</text>'
        );
      };
      const addLine = (first, second, options) => {
        if (!first || !second) return;
        const settings = options || {};
        svg.push(
          '<line x1="' + first.x.toFixed(2) + '" y1="' + first.y.toFixed(2) +
          '" x2="' + second.x.toFixed(2) + '" y2="' + second.y.toFixed(2) +
          '" stroke="' + escapeHtml(settings.colour || stroke) +
          '" stroke-width="' + Number(settings.width || 1.15) +
          '" vector-effect="non-scaling-stroke"' +
          (settings.dash ? ' stroke-dasharray="' + escapeHtml(settings.dash) + '"' : '') +
          (settings.arrow ? ' marker-end="url(#' + lineMarkerId + ')"' : '') +
          ' />'
        );
      };
      const extendedWorldLine = (first, second, startExtension, endExtension) => {
        const dx = second.x - first.x;
        const dy = second.y - first.y;
        const length = Math.hypot(dx, dy) || 1;
        const ux = dx / length;
        const uy = dy / length;
        return [
          { x: first.x - ux * startExtension, y: first.y - uy * startExtension },
          { x: second.x + ux * endExtension, y: second.y + uy * endExtension }
        ];
      };

      if (showAxes) {
        if (yMin <= 0 && yMax >= 0) {
          const axisY = toY(0);
          addLine(
            { x: toX(xMin), y: axisY },
            { x: toX(xMax), y: axisY },
            { width: 1.05, arrow: true }
          );
          if (showAxisLabels) addText(toX(xMax) + 13, axisY + 4, attributes.x_label || attributes.xlabel || "x", "start", 13, { italic:true });
        }
        if (xMin <= 0 && xMax >= 0) {
          const axisX = toX(0);
          addLine(
            { x: axisX, y: toY(yMin) },
            { x: axisX, y: toY(yMax) },
            { width: 1.05, arrow: true }
          );
          if (showAxisLabels) addText(axisX + 9, toY(yMax) - 8, attributes.y_label || attributes.ylabel || "y", "start", 13, { italic:true });
        }
      }

      commands.filter(item => item.command === "CIRCLE").forEach(item => {
        const centre = pointFor(item.subject);
        const radius = parseNoteGraphNumber(item.parts[0]);
        if (!centre || radius === null || radius <= 0) return;
        const centreCanvas = canvasPoint(centre);
        svg.push(
          '<circle cx="' + centreCanvas.x.toFixed(2) + '" cy="' + centreCanvas.y.toFixed(2) +
          '" r="' + (radius * scale).toFixed(2) +
          '" fill="none" stroke="' + stroke + '" stroke-width="1.15" vector-effect="non-scaling-stroke" />'
        );
      });

      commands.filter(item => ["POLYGON", "SHADE_POLYGON", "FILLED_POLYGON"].includes(item.command)).forEach(item => {
        const names = [item.subject, ...item.parts].map(noteSvgLabel).filter(Boolean);
        const polygonPoints = names.map(pointFor).filter(Boolean).map(canvasPoint);
        if (polygonPoints.length < 3) return;
        const shaded = ["SHADE_POLYGON", "FILLED_POLYGON"].includes(item.command);
        svg.push(
          '<polygon points="' + polygonPoints.map(point => point.x.toFixed(2) + ',' + point.y.toFixed(2)).join(' ') +
          '" fill="' + (shaded ? (minimalTheme ? "#e5e7eb" : "#dbeafe") : "none") +
          '" fill-opacity="' + (shaded ? ".82" : "1") +
          '" stroke="' + stroke + '" stroke-width="1.15" vector-effect="non-scaling-stroke" stroke-linejoin="round" />'
        );
      });

      commands.filter(item => item.command === "HELICOPTER").forEach(item => {
        const anchor = canvasPoint(pointFor(item.subject));
        if (!anchor) return;
        const iconScale = Math.max(.55, Math.min(1.8, parseNoteGraphNumber(item.parts[0]) ?? 1));
        const dx = parseNoteGraphNumber(item.parts[1]) ?? 0;
        const dy = parseNoteGraphNumber(item.parts[2]) ?? -58;
        const x = anchor.x + dx;
        const y = anchor.y + dy;
        svg.push(
          '<g data-geometry-icon="helicopter" transform="translate(' + x.toFixed(2) + ' ' + y.toFixed(2) + ') scale(' + iconScale.toFixed(2) + ')" ' +
          'fill="none" stroke="' + stroke + '" stroke-width="1.1" vector-effect="non-scaling-stroke" stroke-linecap="round" stroke-linejoin="round">' +
            '<path d="M -28 0 C -25 -13 -14 -19 1 -17 C 12 -16 19 -10 22 -2 C 14 4 -1 6 -18 4 Z" />' +
            '<path d="M -12 -16 L -6 -5 L 7 -5 L 12 -14" />' +
            '<path d="M 20 -4 L 43 -14 L 48 -12 L 28 1" />' +
            '<path d="M 45 -22 L 45 -4 M 39 -13 L 52 -13" />' +
            '<path d="M -4 -18 L -4 -25 M -36 -25 L 29 -25 M -19 -29 L 17 -21" />' +
            '<path d="M -17 5 L -20 12 M 10 5 L 13 12 M -27 12 L 21 12" />' +
            '<circle cx="-17" cy="-3" r="2.3" fill="' + (minimalTheme ? "#d1d5db" : "#bfdbfe") + '" />' +
          '</g>'
        );
      });

      commands.filter(item => ["SEGMENT", "CHORD", "DIAMETER", "RADIUS", "DASHED", "ARROW", "RAY", "LINE", "TANGENT"].includes(item.command)).forEach(item => {
        const first = pointFor(item.subject);
        const second = pointFor(item.parts[0]);
        if (!first || !second) return;
        let worldFirst = first;
        let worldSecond = second;
        let labelIndex = 1;

        if (["LINE", "TANGENT"].includes(item.command)) {
          const startExtension = Math.max(0, parseNoteGraphNumber(item.parts[1]) ?? 0);
          const endExtension = Math.max(0, parseNoteGraphNumber(item.parts[2]) ?? 0);
          [worldFirst, worldSecond] = extendedWorldLine(first, second, startExtension, endExtension);
          labelIndex = 3;
        }

        const firstCanvas = { x: toX(worldFirst.x), y: toY(worldFirst.y) };
        const secondCanvas = { x: toX(worldSecond.x), y: toY(worldSecond.y) };
        addLine(firstCanvas, secondCanvas, {
          dash: item.command === "DASHED" ? "6 5" : "",
          arrow: ["ARROW", "RAY"].includes(item.command),
          width: item.command === "DIAMETER" ? 1.25 : 1.15
        });

        const label = noteSvgLabel(item.parts[labelIndex] || "");
        if (label) {
          const dx = parseNoteGraphNumber(item.parts[labelIndex + 1]) ?? 0;
          const dy = parseNoteGraphNumber(item.parts[labelIndex + 2]) ?? -8;
          addText((firstCanvas.x + secondCanvas.x) / 2 + dx, (firstCanvas.y + secondCanvas.y) / 2 + dy, label, "middle", 13);
        }
      });

      const labelBoxFor = (x, y, width, anchor) => ({
        left: anchor === "end" ? x - width : anchor === "middle" ? x - width / 2 : x,
        right: anchor === "end" ? x : anchor === "middle" ? x + width / 2 : x + width,
        top: y - responsiveGeometryTextSize,
        bottom: y + Math.max(4, responsiveGeometryTextSize * .3)
      });
      const boxesOverlap = (first, second) => !(
        first.right + 3 < second.left || first.left - 3 > second.right ||
        first.bottom + 2 < second.top || first.top - 2 > second.bottom
      );
      const annotationLabelBoxes = [];

      /* Geometry annotations must never be crossed by a side, diagonal or
       * construction line. Keep a canvas-space list of every drawn edge so
       * angle labels can choose the nearest genuinely clear position. */
      const geometryLineObstacles = [];
      const rememberGeometryObstacle = (first, second) => {
        if (!first || !second) return;
        geometryLineObstacles.push({
          first:{ x:Number(first.x), y:Number(first.y) },
          second:{ x:Number(second.x), y:Number(second.y) }
        });
      };

      commands
        .filter(item => ["SEGMENT", "CHORD", "DIAMETER", "RADIUS", "DASHED", "ARROW", "RAY", "LINE", "TANGENT"].includes(item.command))
        .forEach(item => {
          const first = pointFor(item.subject);
          const second = pointFor(item.parts[0]);
          if (!first || !second) return;
          let worldFirst = first;
          let worldSecond = second;
          if (["LINE", "TANGENT"].includes(item.command)) {
            const startExtension = Math.max(0, parseNoteGraphNumber(item.parts[1]) ?? 0);
            const endExtension = Math.max(0, parseNoteGraphNumber(item.parts[2]) ?? 0);
            [worldFirst, worldSecond] = extendedWorldLine(first, second, startExtension, endExtension);
          }
          rememberGeometryObstacle(canvasPoint(worldFirst), canvasPoint(worldSecond));
        });

      commands
        .filter(item => ["POLYGON", "SHADE_POLYGON", "FILLED_POLYGON"].includes(item.command))
        .forEach(item => {
          const polygonPoints = [item.subject, ...item.parts]
            .map(pointFor)
            .filter(Boolean)
            .map(canvasPoint);
          if (polygonPoints.length < 3) return;
          polygonPoints.forEach((point, index) => {
            rememberGeometryObstacle(point, polygonPoints[(index + 1) % polygonPoints.length]);
          });
        });

      commands.filter(item => item.command === "CIRCLE").forEach(item => {
        const centre = canvasPoint(pointFor(item.subject));
        const worldRadius = parseNoteGraphNumber(item.parts[0]);
        if (!centre || worldRadius === null || worldRadius <= 0) return;
        const circleRadius = worldRadius * scale;
        let previous = { x:centre.x + circleRadius, y:centre.y };
        for (let index = 1; index <= 32; index += 1) {
          const theta = index / 32 * Math.PI * 2;
          const next = {
            x:centre.x + circleRadius * Math.cos(theta),
            y:centre.y + circleRadius * Math.sin(theta)
          };
          rememberGeometryObstacle(previous, next);
          previous = next;
        }
      });

      if (showAxes) {
        if (yMin <= 0 && yMax >= 0) {
          rememberGeometryObstacle({ x:toX(xMin), y:toY(0) }, { x:toX(xMax), y:toY(0) });
        }
        if (xMin <= 0 && xMax >= 0) {
          rememberGeometryObstacle({ x:toX(0), y:toY(yMin) }, { x:toX(0), y:toY(yMax) });
        }
      }

      const segmentTouchesLabelBox = (segment, box, padding) => {
        const inset = Number(padding || 0);
        const left = box.left - inset;
        const right = box.right + inset;
        const top = box.top - inset;
        const bottom = box.bottom + inset;
        const x0 = segment.first.x;
        const y0 = segment.first.y;
        const dx = segment.second.x - x0;
        const dy = segment.second.y - y0;
        let minimum = 0;
        let maximum = 1;
        const clip = (p, q) => {
          if (Math.abs(p) < 1e-9) return q >= 0;
          const ratio = q / p;
          if (p < 0) {
            if (ratio > maximum) return false;
            if (ratio > minimum) minimum = ratio;
          } else {
            if (ratio < minimum) return false;
            if (ratio < maximum) maximum = ratio;
          }
          return true;
        };
        return clip(-dx, x0 - left) && clip(dx, right - x0) &&
          clip(-dy, y0 - top) && clip(dy, bottom - y0) && minimum <= maximum;
      };
      const geometryCollisionCount = box => geometryLineObstacles.reduce(
        (total, segment) => total + (segmentTouchesLabelBox(segment, box, 0) ? 1 : 0),
        0
      );

      const drawAngle = (first, vertex, second, label, radius, labelDx, labelDy, options) => {
        const a = canvasPoint(first);
        const b = canvasPoint(vertex);
        const c = canvasPoint(second);
        if (!a || !b || !c) return;
        const settings = options || {};
        let startAngle = Math.atan2(a.y - b.y, a.x - b.x);
        let endAngle = Math.atan2(c.y - b.y, c.x - b.x);
        let delta = endAngle - startAngle;
        while (delta > Math.PI) delta -= 2 * Math.PI;
        while (delta < -Math.PI) delta += 2 * Math.PI;
        if (settings.reflex) {
          delta = delta >= 0 ? delta - 2 * Math.PI : delta + 2 * Math.PI;
        }
        const arcRadius = Math.max(10, Math.min(55, radius || 24));
        const normalisedAngleLabel = String(label || "")
          .replace(/\s+/g, "")
          .replace(/[{}$()]/g, "")
          .replace(/\^?\\circ/gi, "°")
          .replace(/\\degree/gi, "°");
        const isExactRightAngle = !settings.reflex && /^90(?:[.,]0+)?°?$/.test(normalisedAngleLabel);

        if (isExactRightAngle) {
          const firstLength = Math.hypot(a.x - b.x, a.y - b.y) || 1;
          const secondLength = Math.hypot(c.x - b.x, c.y - b.y) || 1;
          const firstUnit = { x:(a.x - b.x) / firstLength, y:(a.y - b.y) / firstLength };
          const secondUnit = { x:(c.x - b.x) / secondLength, y:(c.y - b.y) / secondLength };
          const squareSize = Math.max(9, Math.min(18, arcRadius * .82));
          const squareFirst = { x:b.x + firstUnit.x * squareSize, y:b.y + firstUnit.y * squareSize };
          const squareCorner = {
            x:squareFirst.x + secondUnit.x * squareSize,
            y:squareFirst.y + secondUnit.y * squareSize
          };
          const squareSecond = { x:b.x + secondUnit.x * squareSize, y:b.y + secondUnit.y * squareSize };
          svg.push(
            '<path class="geometryRightAngle" d="M ' + b.x.toFixed(2) + ' ' + b.y.toFixed(2) +
            ' L ' + squareFirst.x.toFixed(2) + ' ' + squareFirst.y.toFixed(2) +
            ' L ' + squareCorner.x.toFixed(2) + ' ' + squareCorner.y.toFixed(2) +
            ' L ' + squareSecond.x.toFixed(2) + ' ' + squareSecond.y.toFixed(2) +
            ' Z" fill="none" stroke="' + stroke + '" stroke-width="1.05" vector-effect="non-scaling-stroke" />'
          );
          rememberGeometryObstacle(squareFirst, squareCorner);
          rememberGeometryObstacle(squareCorner, squareSecond);
          return;
        }

        const startPoint = { x: b.x + arcRadius * Math.cos(startAngle), y: b.y + arcRadius * Math.sin(startAngle) };
        const endPoint = { x: b.x + arcRadius * Math.cos(startAngle + delta), y: b.y + arcRadius * Math.sin(startAngle + delta) };
        if (!settings.suppressArc) {
          svg.push(
            '<path d="M ' + startPoint.x.toFixed(2) + ' ' + startPoint.y.toFixed(2) +
            ' A ' + arcRadius + ' ' + arcRadius + ' 0 ' + (Math.abs(delta) > Math.PI ? 1 : 0) + ' ' + (delta >= 0 ? 1 : 0) + ' ' +
            endPoint.x.toFixed(2) + ' ' + endPoint.y.toFixed(2) +
            '" fill="none" stroke="' + stroke + '" stroke-width="1.05" vector-effect="non-scaling-stroke"' +
            (settings.arrow ? ' marker-end="url(#' + lineMarkerId + ')"' : '') + ' />'
          );
          const arcSteps = Math.max(6, Math.ceil(Math.abs(delta) / (Math.PI / 18)));
          let previousArcPoint = startPoint;
          for (let index = 1; index <= arcSteps; index += 1) {
            const theta = startAngle + delta * index / arcSteps;
            const nextArcPoint = {
              x:b.x + arcRadius * Math.cos(theta),
              y:b.y + arcRadius * Math.sin(theta)
            };
            rememberGeometryObstacle(previousArcPoint, nextArcPoint);
            previousArcPoint = nextArcPoint;
          }
        }
        const middle = startAngle + delta / 2;
        if (label) {
          const radial = { x: Math.cos(middle), y: Math.sin(middle) };
          const tangent = { x: -radial.y, y: radial.x };
          const textWidth = Math.max(20, estimateGeometryTextWidth(label));
          /* Find the nearest clear position without covering a diagram line. */
          const centralTextWidth = Math.max(textWidth, Number(settings.centralTextWidth) || 0);
          const centralSpacing = settings.central
            ? Math.max(28, responsiveGeometryTextSize * 1.25, centralTextWidth * .5 + 20)
            : 0;
          const localDistance = arcRadius + Math.max(7, responsiveGeometryTextSize * .42) + centralSpacing;
          /* Give narrow apex angles enough room for long expressions. */
          const maximumDistance = arcRadius + Math.min(110, Math.max(50, textWidth * 1.65));
          const lateralNudge = Math.min(18, Math.max(6, textWidth * .16));
          const candidateOffsets = [];
          for (let distance = localDistance; distance <= maximumDistance; distance += 3) {
            candidateOffsets.push({ distance, tangent:0 });
            candidateOffsets.push({ distance, tangent:lateralNudge });
            candidateOffsets.push({ distance, tangent:-lateralNudge });
          }
          let labelX = b.x + localDistance * radial.x + (labelDx || 0);
          let labelY = b.y + localDistance * radial.y + (labelDy || 0) + 4;
          let bestCandidate = null;

          for (const [candidateIndex, candidate] of candidateOffsets.entries()) {
            const appliedDx = labelDx || 0;
            const appliedDy = labelDy || 0;
            const candidateX = b.x + candidate.distance * radial.x + candidate.tangent * tangent.x + appliedDx;
            const candidateY = b.y + candidate.distance * radial.y + candidate.tangent * tangent.y + appliedDy + 4;
            const candidateBox = labelBoxFor(candidateX, candidateY, textWidth, "middle");
            const inside = candidateBox.left >= 4 && candidateBox.right <= width - 4 &&
              candidateBox.top >= 4 && candidateBox.bottom <= height - 4;
            if (!inside) continue;
            const labelConflicts = annotationLabelBoxes.filter(box => boxesOverlap(candidateBox, box)).length;
            const lineConflicts = geometryCollisionCount(candidateBox);
            const score = lineConflicts * 100000 + labelConflicts * 10000 + candidateIndex;
            if (!bestCandidate || score < bestCandidate.score) {
              bestCandidate = { x:candidateX, y:candidateY, box:candidateBox, lineConflicts, score };
            }
            if (labelConflicts === 0 && lineConflicts === 0) break;
          }

          if (bestCandidate) {
            labelX = bestCandidate.x;
            labelY = bestCandidate.y;
          }

          addText(labelX, labelY, label, "middle", 13);
          annotationLabelBoxes.push(labelBoxFor(labelX, labelY, textWidth, "middle"));
        }
      };

      const rightAngleDefinitions = commands
        .filter(item => item.command === "RIGHT_ANGLE")
        .map(item => ({
          first:pointFor(item.subject),
          vertex:pointFor(item.parts[0]),
          second:pointFor(item.parts[1]),
          vertexName:noteSvgLabel(item.parts[0] || ""),
          markerSize:Math.max(7, Math.min(22, parseNoteGraphNumber(item.parts[2]) ?? 11))
        }))
        .filter(item => item.first && item.vertex && item.second);
      const pointsCoincide = (first, second) =>
        Math.hypot(first.x - second.x, first.y - second.y) < 1e-7;
      const raysCoincide = (first, vertex, otherFirst, otherVertex) => {
        const firstDx = first.x - vertex.x;
        const firstDy = first.y - vertex.y;
        const otherDx = otherFirst.x - otherVertex.x;
        const otherDy = otherFirst.y - otherVertex.y;
        const firstLength = Math.hypot(firstDx, firstDy);
        const otherLength = Math.hypot(otherDx, otherDy);
        if (!firstLength || !otherLength) return false;
        return (firstDx * otherDx + firstDy * otherDy) / (firstLength * otherLength) > .9995;
      };
      const angleHasRightAngleSquare = (first, vertex, second) => rightAngleDefinitions.some(rightAngle => {
        if (!pointsCoincide(vertex, rightAngle.vertex)) return false;
        return (
          raysCoincide(first, vertex, rightAngle.first, rightAngle.vertex) &&
          raysCoincide(second, vertex, rightAngle.second, rightAngle.vertex)
        ) || (
          raysCoincide(first, vertex, rightAngle.second, rightAngle.vertex) &&
          raysCoincide(second, vertex, rightAngle.first, rightAngle.vertex)
        );
      });
      const normaliseAngleValue = value => String(value || "")
        .replace(/\s+/g, "")
        .replace(/[{}$()]/g, "")
        .replace(/\^?\\circ/gi, "°")
        .replace(/\\degree/gi, "°");
      const numericRightAngleDefinitions = commands
        .filter(item =>
          ["ANGLE", "ARC", "ANGLE_ARROW"].includes(item.command) &&
          /^90(?:[.,]0+)?°?$/.test(normaliseAngleValue(noteSvgLabel(item.parts[2] || "")))
        )
        .map(item => ({
          first:pointFor(item.subject),
          vertex:pointFor(item.parts[0]),
          second:pointFor(item.parts[1]),
          vertexName:noteSvgLabel(item.parts[0] || ""),
          markerSize:Math.max(
            9,
            Math.min(18, Math.max(10, Math.min(55, parseNoteGraphNumber(item.parts[3]) ?? 24)) * .82)
          )
        }))
        .filter(item => item.first && item.vertex && item.second);
      const everyRightAngleDefinition = rightAngleDefinitions.concat(numericRightAngleDefinitions);
      const raySeparation = (first, vertex, second, otherVertex) => {
        const firstDx = first.x - vertex.x;
        const firstDy = first.y - vertex.y;
        const secondDx = second.x - otherVertex.x;
        const secondDy = second.y - otherVertex.y;
        const denominator = Math.hypot(firstDx, firstDy) * Math.hypot(secondDx, secondDy);
        if (!denominator) return Math.PI;
        const cosine = Math.max(-1, Math.min(1, (firstDx * secondDx + firstDy * secondDy) / denominator));
        return Math.acos(cosine);
      };
      const rayFallsInsideRightAngle = (rayPoint, vertex, rightAngle) => {
        const sector = raySeparation(rightAngle.first, rightAngle.vertex, rightAngle.second, rightAngle.vertex);
        if (sector < Math.PI * .35 || sector > Math.PI * .65) return false;
        const firstPart = raySeparation(rightAngle.first, rightAngle.vertex, rayPoint, vertex);
        const secondPart = raySeparation(rayPoint, vertex, rightAngle.second, rightAngle.vertex);
        return firstPart + secondPart <= sector + .015;
      };
      const angleFallsInsideRightAngle = (first, vertex, second) => everyRightAngleDefinition.some(rightAngle =>
        pointsCoincide(vertex, rightAngle.vertex) &&
        rayFallsInsideRightAngle(first, vertex, rightAngle) &&
        rayFallsInsideRightAngle(second, vertex, rightAngle)
      );
      const labelledAngleDefinitions = commands
        .filter(item =>
          ["ANGLE", "ARC", "ANGLE_ARROW"].includes(item.command) &&
          noteSvgLabel(item.parts[2] || "") &&
          !isDuplicateRightAngleCommand(item)
        )
        .map(item => ({
          item,
          first:pointFor(item.subject),
          vertex:pointFor(item.parts[0]),
          second:pointFor(item.parts[1]),
          vertexName:noteSvgLabel(item.parts[0] || "")
        }))
        .filter(item => item.first && item.vertex && item.second);
      const angleSharesOneBoundary = (item, first, vertex, second) => {
        const vertexName = noteSvgLabel(item.parts[0] || "");
        if (centralAngleVertexNames.has(vertexName)) return false;
        return labelledAngleDefinitions.some(other => {
          if (other.item === item || !pointsCoincide(vertex, other.vertex)) return false;
          const sharedDirections = [
            raysCoincide(first, vertex, other.first, other.vertex) ||
              raysCoincide(first, vertex, other.second, other.vertex),
            raysCoincide(second, vertex, other.first, other.vertex) ||
              raysCoincide(second, vertex, other.second, other.vertex)
          ].filter(Boolean).length;
          return sharedDirections === 1;
        });
      };

      commands.filter(item => ["ANGLE", "ARC", "ANGLE_ARROW", "REFLEX_ANGLE"].includes(item.command)).forEach(item => {
        const first = pointFor(item.subject);
        const vertex = pointFor(item.parts[0]);
        const second = pointFor(item.parts[1]);
        if (!first || !vertex || !second) return;
        if (item.command !== "REFLEX_ANGLE" && angleHasRightAngleSquare(first, vertex, second)) return;
        const label = noteSvgLabel(item.parts[2] || "");
        const radius = parseNoteGraphNumber(item.parts[3]) ?? 24;
        const labelDx = parseNoteGraphNumber(item.parts[4]) ?? 0;
        const labelDy = parseNoteGraphNumber(item.parts[5]) ?? 0;
        drawAngle(first, vertex, second, label, radius, labelDx, labelDy, {
          reflex: item.command === "REFLEX_ANGLE",
          arrow: ["ANGLE_ARROW", "REFLEX_ANGLE"].includes(item.command),
          central: centralAngleVertexNames.has(noteSvgLabel(item.parts[0] || "")),
          centralTextWidth: centralAngleMaximumTextWidth.get(noteSvgLabel(item.parts[0] || "")) || 0,
          suppressArc: item.command !== "REFLEX_ANGLE" && (
            angleFallsInsideRightAngle(first, vertex, second) ||
            angleSharesOneBoundary(item, first, vertex, second)
          )
        });
      });

      commands.filter(item => item.command === "RIGHT_ANGLE").forEach(item => {
        const first = canvasPoint(pointFor(item.subject));
        const vertex = canvasPoint(pointFor(item.parts[0]));
        const second = canvasPoint(pointFor(item.parts[1]));
        if (!first || !vertex || !second) return;
        const size = Math.max(7, Math.min(22, parseNoteGraphNumber(item.parts[2]) ?? 11));
        const firstLength = Math.hypot(first.x - vertex.x, first.y - vertex.y) || 1;
        const secondLength = Math.hypot(second.x - vertex.x, second.y - vertex.y) || 1;
        const u = { x: (first.x - vertex.x) / firstLength, y: (first.y - vertex.y) / firstLength };
        const v = { x: (second.x - vertex.x) / secondLength, y: (second.y - vertex.y) / secondLength };
        const p1 = { x: vertex.x + u.x * size, y: vertex.y + u.y * size };
        const p2 = { x: p1.x + v.x * size, y: p1.y + v.y * size };
        const p3 = { x: vertex.x + v.x * size, y: vertex.y + v.y * size };
        svg.push(
          '<path class="geometryRightAngle" d="M ' + vertex.x.toFixed(2) + ' ' + vertex.y.toFixed(2) +
          ' L ' + p1.x.toFixed(2) + ' ' + p1.y.toFixed(2) +
          ' L ' + p2.x.toFixed(2) + ' ' + p2.y.toFixed(2) +
          ' L ' + p3.x.toFixed(2) + ' ' + p3.y.toFixed(2) +
          ' Z" fill="none" stroke="' + stroke + '" stroke-width="1.05" vector-effect="non-scaling-stroke" />'
        );
      });

      const uniqueRightAngleDefinitions = everyRightAngleDefinition.filter((definition, index, values) =>
        values.findIndex(other => pointsCoincide(definition.vertex, other.vertex) && (
          raysCoincide(definition.first, definition.vertex, other.first, other.vertex) &&
          raysCoincide(definition.second, definition.vertex, other.second, other.vertex) ||
          raysCoincide(definition.first, definition.vertex, other.second, other.vertex) &&
          raysCoincide(definition.second, definition.vertex, other.first, other.vertex)
        )) === index
      );
      const connectedRayPoints = rightAngle => {
        const candidates = [];
        straightPrimitives.forEach(primitive => {
          if (primitive.firstName === rightAngle.vertexName) {
            const point = pointFor(primitive.secondName);
            if (point) candidates.push(point);
          } else if (primitive.secondName === rightAngle.vertexName) {
            const point = pointFor(primitive.firstName);
            if (point) candidates.push(point);
          } else if (primitiveContainsPoint(primitive, rightAngle.vertexName)) {
            const first = pointFor(primitive.firstName);
            const second = pointFor(primitive.secondName);
            if (first) candidates.push(first);
            if (second) candidates.push(second);
          }
        });
        return candidates.filter((candidate, index, values) =>
          !raysCoincide(candidate, rightAngle.vertex, rightAngle.first, rightAngle.vertex) &&
          !raysCoincide(candidate, rightAngle.vertex, rightAngle.second, rightAngle.vertex) &&
          rayFallsInsideRightAngle(candidate, rightAngle.vertex, rightAngle) &&
          values.findIndex(other => raysCoincide(candidate, rightAngle.vertex, other, rightAngle.vertex)) === index
        );
      };
      uniqueRightAngleDefinitions.forEach(rightAngle => {
        const vertex = canvasPoint(rightAngle.vertex);
        const first = canvasPoint(rightAngle.first);
        const second = canvasPoint(rightAngle.second);
        if (!vertex || !first || !second) return;
        const firstLength = Math.hypot(first.x - vertex.x, first.y - vertex.y) || 1;
        const secondLength = Math.hypot(second.x - vertex.x, second.y - vertex.y) || 1;
        const firstUnit = { x:(first.x - vertex.x) / firstLength, y:(first.y - vertex.y) / firstLength };
        const secondUnit = { x:(second.x - vertex.x) / secondLength, y:(second.y - vertex.y) / secondLength };
        connectedRayPoints(rightAngle).forEach(rayPoint => {
          const canvasRay = canvasPoint(rayPoint);
          if (!canvasRay) return;
          const rayLength = Math.hypot(canvasRay.x - vertex.x, canvasRay.y - vertex.y) || 1;
          const rayUnit = { x:(canvasRay.x - vertex.x) / rayLength, y:(canvasRay.y - vertex.y) / rayLength };
          const firstComponent = Math.max(.001, rayUnit.x * firstUnit.x + rayUnit.y * firstUnit.y);
          const secondComponent = Math.max(.001, rayUnit.x * secondUnit.x + rayUnit.y * secondUnit.y);
          const crossingDistance = Math.min(
            rightAngle.markerSize / firstComponent,
            rightAngle.markerSize / secondComponent
          );
          const fromDistance = Math.max(0, crossingDistance - 3.2);
          const toDistance = Math.min(rayLength, crossingDistance + 3.2);
          const from = { x:vertex.x + rayUnit.x * fromDistance, y:vertex.y + rayUnit.y * fromDistance };
          const to = { x:vertex.x + rayUnit.x * toDistance, y:vertex.y + rayUnit.y * toDistance };
          svg.push(
            '<line class="geometryRightAngleRayGap" x1="' + from.x.toFixed(2) + '" y1="' + from.y.toFixed(2) +
            '" x2="' + to.x.toFixed(2) + '" y2="' + to.y.toFixed(2) +
            '" stroke="#fff" stroke-width="3.4" stroke-linecap="round" vector-effect="non-scaling-stroke" />'
          );
          svg.push(
            '<line class="geometryRightAngleRay" x1="' + from.x.toFixed(2) + '" y1="' + from.y.toFixed(2) +
            '" x2="' + to.x.toFixed(2) + '" y2="' + to.y.toFixed(2) +
            '" stroke="' + stroke + '" stroke-width="1.05" stroke-linecap="round" vector-effect="non-scaling-stroke" />'
          );
        });
      });

      commands.filter(item => ["EQUAL", "PARALLEL"].includes(item.command)).forEach(item => {
        const first = canvasPoint(pointFor(item.subject));
        const second = canvasPoint(pointFor(item.parts[0]));
        if (!first || !second) return;
        const count = Math.max(1, Math.min(3, Math.round(parseNoteGraphNumber(item.parts[1]) ?? 1)));
        const dx = second.x - first.x;
        const dy = second.y - first.y;
        const length = Math.hypot(dx, dy) || 1;
        const u = { x: dx / length, y: dy / length };
        const n = { x: -u.y, y: u.x };
        const positionRatio = Math.max(.15, Math.min(.85, parseNoteGraphNumber(item.parts[2]) ?? .5));
        const middle = {
          x: first.x + (second.x - first.x) * positionRatio,
          y: first.y + (second.y - first.y) * positionRatio
        };

        for (let index = 0; index < count; index += 1) {
          const along = (index - (count - 1) / 2) * 8;
          const centre = { x: middle.x + u.x * along, y: middle.y + u.y * along };
          if (item.command === "EQUAL") {
            addLine(
              { x: centre.x - n.x * 5, y: centre.y - n.y * 5 },
              { x: centre.x + n.x * 5, y: centre.y + n.y * 5 },
              { width: 1.1 }
            );
          } else {
            const tip = { x: centre.x + u.x * 5, y: centre.y + u.y * 5 };
            const back = { x: centre.x - u.x * 5, y: centre.y - u.y * 5 };
            svg.push(
              '<path d="M ' + (back.x + n.x * 3.3).toFixed(2) + ' ' + (back.y + n.y * 3.3).toFixed(2) +
              ' L ' + tip.x.toFixed(2) + ' ' + tip.y.toFixed(2) +
              ' L ' + (back.x - n.x * 3.3).toFixed(2) + ' ' + (back.y - n.y * 3.3).toFixed(2) +
              ' Z" fill="' + stroke + '" stroke="none" />'
            );
          }
        }
      });

      commands.filter(item => item.command === "TEXT").forEach(item => {
        const x = parseNoteGraphNumber(item.subject);
        const y = parseNoteGraphNumber(item.parts[0]);
        if (x === null || y === null) return;
        const dx = parseNoteGraphNumber(item.parts[2]) ?? 0;
        const dy = parseNoteGraphNumber(item.parts[3]) ?? 0;
        const anchor = String(item.parts[4] || "middle").toLowerCase();
        addText(toX(x) + dx, toY(y) + dy, item.parts[1] || "", anchor, 13);
      });

      Object.values(points).forEach(point => {
        const canvas = canvasPoint(point);
        if (point.showDot || centralAngleVertexNames.has(point.name)) {
          svg.push('<circle cx="' + canvas.x.toFixed(2) + '" cy="' + canvas.y.toFixed(2) + '" r="2.1" fill="#111827" />');
        }
      });

      const placedLabelBoxes = annotationLabelBoxes.slice();
      const pointLabelTouchesGeometry = box => geometryLineObstacles.some(
        segment => segmentTouchesLabelBox(segment, box, 0)
      );
      const diagramCentre = { x: offsetX + usedWidth / 2, y: offsetY + usedHeight / 2 };
      Object.values(points).forEach(point => {
        if (!point.label) return;
        const canvas = canvasPoint(point);
        let dx = point.dx;
        let dy = point.dy;
        let anchor = dx < 0 ? "end" : "start";
        const isCentralAngleVertex = centralAngleVertexNames.has(point.name);
        if (isCentralAngleVertex) {
          dx = Math.max(18, responsiveGeometryTextSize * 1.15);
          dy = 5;
          anchor = "start";
        }
        const textWidth = Math.max(8, estimateGeometryTextWidth(point.label));

        const preferredBox = labelBoxFor(canvas.x + dx, canvas.y + dy, textWidth, anchor);
        const preferredConflicts =
          placedLabelBoxes.some(box => boxesOverlap(preferredBox, box)) ||
          pointLabelTouchesGeometry(preferredBox);

        if (!isCentralAngleVertex && (point.autoLabel || preferredConflicts)) {
          const vx = canvas.x - diagramCentre.x;
          const vy = canvas.y - diagramCentre.y;
          const length = Math.hypot(vx, vy);
          const outward = length > 10
            ? { x: vx / length * 12, y: vy / length * 12 + 4 }
            : { x: 10, y: -9 };
          if (vy > 10) outward.y = Math.max(14, outward.y);
          if (vy < -10) outward.y = Math.min(-10, outward.y);
          const candidates = [
            ...(point.autoLabel ? [] : [{ x:dx, y:dy }]),
            outward,
            { x: 10, y: -9 }, { x: -10, y: -9 },
            { x: 10, y: 17 }, { x: -10, y: 17 },
            { x: 16, y: 4 }, { x: -16, y: 4 },
            { x: 0, y: -15 }, { x: 0, y: 21 }
          ];
          for (const candidate of candidates) {
            const candidateAnchor = Math.abs(candidate.x) < 4 ? "middle" : candidate.x < 0 ? "end" : "start";
            const candidateBox = labelBoxFor(canvas.x + candidate.x, canvas.y + candidate.y, textWidth, candidateAnchor);
            const inside = candidateBox.left >= offsetX - 6 && candidateBox.right <= offsetX + usedWidth + 6 &&
              candidateBox.top >= offsetY - 8 && candidateBox.bottom <= offsetY + usedHeight + 8;
            if (
              inside &&
              !placedLabelBoxes.some(box => boxesOverlap(candidateBox, box)) &&
              !pointLabelTouchesGeometry(candidateBox)
            ) {
              dx = candidate.x;
              dy = candidate.y;
              anchor = candidateAnchor;
              break;
            }
          }
        }

        const labelX = canvas.x + dx;
        const labelY = canvas.y + dy;
        addText(labelX, labelY, point.label, anchor, 13);
        placedLabelBoxes.push(labelBoxFor(labelX, labelY, textWidth, anchor));
      });

      svg.push('</g>');
      const mobileBounds = [];
      geometryLineObstacles.forEach(segment => {
        mobileBounds.push({ left:segment.first.x, right:segment.first.x, top:segment.first.y, bottom:segment.first.y });
        mobileBounds.push({ left:segment.second.x, right:segment.second.x, top:segment.second.y, bottom:segment.second.y });
      });
      placedLabelBoxes.forEach(box => mobileBounds.push(box));
      Object.values(points).forEach(point => {
        const canvas = canvasPoint(point);
        mobileBounds.push({ left:canvas.x, right:canvas.x, top:canvas.y, bottom:canvas.y });
      });
      const contentLeft = Math.min(...mobileBounds.map(box => box.left));
      const contentRight = Math.max(...mobileBounds.map(box => box.right));
      const contentTop = Math.min(...mobileBounds.map(box => box.top));
      const contentBottom = Math.max(...mobileBounds.map(box => box.bottom));
      const mobileWindow = (minimum, maximum, limit, minimumSize, padding) => {
        const centre = (minimum + maximum) / 2;
        const size = Math.min(limit, Math.max(minimumSize, maximum - minimum + padding * 2));
        const start = Math.max(0, Math.min(limit - size, centre - size / 2));
        return { start, size };
      };
      const mobileHorizontal = mobileWindow(contentLeft, contentRight, width, 300, 18);
      const mobileVertical = mobileWindow(contentTop, contentBottom, height, 240, 22);
      const desktopViewBox = '0 0 ' + width + ' ' + height;
      const mobileViewBox = [
        mobileHorizontal.start.toFixed(2),
        mobileVertical.start.toFixed(2),
        mobileHorizontal.size.toFixed(2),
        mobileVertical.size.toFixed(2)
      ].join(' ');
      const activeViewBox = useMobileGeometryView ? mobileViewBox : desktopViewBox;
      return '<div class="noteVisualBlock' + (minimalTheme ? ' minimalDiagramTheme' : '') + '">' +
        (title ? '<div class="noteVisualTitle">' + renderNoteVisualTitle(title) + '</div>' : '') +
        '<div class="generatedNoteGraphWrap"><svg class="generatedNoteDiagram generatedNoteGeometry" viewBox="' + activeViewBox + '" data-desktop-view-box="' + desktopViewBox + '" data-mobile-view-box="' + mobileViewBox + '" data-geometry-renderer="clean-shared-angle-vertices-v18" style="--geometry-text-size:' + responsiveGeometryTextSize.toFixed(2) + 'px" role="img" aria-label="' + escapeHtml(accessibleTitle) + '">' + svg.join("") + '</svg></div></div>';
    }


    const renderers = Object.freeze({
      TABLE: renderNoteTableBlock, FREQUENCY_TABLE: renderNoteTableBlock,
      GRAPH: renderNoteGraphBlock, HISTOGRAM: renderHistogramBlock,
      BOX_PLOT: renderBoxPlotBlock, BOX_WHISKER: renderBoxPlotBlock,
      PIE_CHART: renderPieChartBlock, PIE: renderPieChartBlock,
      RULE_DIAGRAM: renderRuleDiagramBlock, RULE: renderRuleDiagramBlock,
      PATTERN: renderPatternBlock, FUNCTION_GRAPH: renderFunctionGraphBlock,
      TRIG_GRAPH: renderTrigGraphBlock, VENN: renderVennBlock,
      TREE: renderTreeBlock, CIRCLE: renderCircleBlock, GEOMETRY: renderGeometryBlock
    });
    return (type, attributes, body) => {
      if (!Object.hasOwn(renderers, type)) throw new Error("Unsupported quiz visual type: " + type);
      if (body.length > 20000 || body.split("\n").length > 150) throw new Error("Quiz visual exceeds the PDF size limit.");
      const output = renderers[type](attributes, body);
      if (!output || /class="noteVisualError"/.test(output)) throw new Error("Could not render quiz visual: " + type);
      return output;
    };
}
