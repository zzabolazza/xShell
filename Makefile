# xShell — portable Make entrypoints; Node handles OS-specific operations.
.DEFAULT_GOAL := help
.PHONY: help test install uninstall

# Forward overrides through the environment rather than shell interpolation.
export PREFIX

help test install uninstall:
	node scripts/build.mjs $@
