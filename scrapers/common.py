"""Utilitas bersama untuk skrip scraper gratis Upscale Leads.

Protokol keluaran: satu objek JSON per baris di stdout.
  {"type": "item", ...}      data hasil
  {"type": "progress", "message": "..."}
  {"type": "warn", "message": "..."}
  {"type": "error", "message": "..."}
"""
import json
import random
import sys
import time

UA = ("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
      "(KHTML, like Gecko) Chrome/126.0 Safari/537.36")


def emit(kind, **data):
    sys.stdout.write(json.dumps({"type": kind, **data}, ensure_ascii=False) + "\n")
    sys.stdout.flush()


def progress(msg):
    emit("progress", message=msg)


def warn(msg):
    emit("warn", message=msg)


def fail(msg, code=1):
    emit("error", message=msg)
    sys.exit(code)


def polite_pause(lo=1.0, hi=2.5):
    """Jeda acak agar tidak membebani situs & mengurangi risiko diblokir."""
    time.sleep(random.uniform(lo, hi))
