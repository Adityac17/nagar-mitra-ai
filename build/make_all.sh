#!/usr/bin/env bash
# Builds docs/NagarMitra_Case_Study_140_Report.pdf and docs/NagarMitra_Case_Study_140_Presentation.pptx
# from the saved runs. Needs: node 18+, python3 with reportlab, matplotlib, pypdf, python-pptx, pillow.
#
#   bash build/make_all.sh                                   # reads results/
#   RESULTS_DIR=/tmp/mock_results OUT_DIR=build/preview/mock bash build/make_all.sh   # test with other data
#
# RESULTS_DIR  folder with run_*.json, decisions.json, timings.json, overrides.json (default: results/)
# OUT_DIR      where the PDF and PPTX are written (default: docs/)
# METRICS      intermediate numbers file (default: build/metrics.json)
# PENDING_DETAIL=1 lists every pending value instead of grouped counts.
set -euo pipefail
cd "$(dirname "$0")/.."
export METRICS="${METRICS:-build/metrics.json}"
node build/metrics.js "$METRICS"
python3 build/make_report.py
python3 build/make_ppt.py
