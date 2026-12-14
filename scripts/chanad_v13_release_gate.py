#!/usr/bin/env python3
"""Backward-compatible alias for the current CHANAD static release gate."""
from pathlib import Path
import runpy
runpy.run_path(str(Path(__file__).with_name('chanad_release_gate.py')), run_name='__main__')
