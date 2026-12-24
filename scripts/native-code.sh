#!/bin/bash
# Machine code in the macOS release. Sourced by build-release.sh, which checks the stage, and by
# verify-release.sh, which checks what the recipient unpacks.
#
# The release needs no native module: the official Node.js binary is the only machine code in it, and its
# publisher signed it. Any other binary would need a signature and a minimum-macOS check of its own, so both
# scripts fail on one instead of checking it.

# Prints every file under directory $1 that holds machine code for any system (Mach-O, ELF, PE, static library),
# relative to $1 and sorted. Judged by content: a library without its usual extension is found too.
native_files() {
  (cd "$1" && find . -type f -print0 | xargs -0 file -h -0 | tr '\0' '\t' \
    | awk -F'\t: ' '$2 ~ /Mach-O|ELF |PE32|ar archive/ { print substr($1, 3) }' | sort -u)
}

# Prints "OK <version>" when Mach-O file $1 declares a minimum macOS of at most $2, else "FAIL <reason>".
# Load commands only (LC_BUILD_VERSION minos / LC_VERSION_MIN_MACOSX): not a run on that macOS version.
minimum_os() {
  vtool -show-build "$1" 2>&1 | awk -v floor="$2" '
    function ver(s,  p, n) { n = split(s, p, "."); return p[1] * 10000 + (n > 1 ? p[2] : 0) * 100 + (n > 2 ? p[3] : 0) }
    /^ *cmd LC_BUILD_VERSION/ { mode = "build"; next }
    /^ *cmd LC_VERSION_MIN_MACOSX/ { mode = "legacy"; next }
    /^ *cmd LC_VERSION_MIN_/ { bad = "non-macOS minimum-version command " $2; mode = ""; next }
    mode == "build" && $1 == "platform" && $2 != "MACOS" { bad = "platform " $2 }
    mode == "build" && $1 == "minos" { found++; if (ver($2) > ver(floor)) bad = "minos " $2 " > " floor; if (top == "" || ver($2) > ver(top)) top = $2; mode = "" }
    mode == "legacy" && $1 == "version" { found++; if (ver($2) > ver(floor)) bad = "minos " $2 " > " floor; if (top == "" || ver($2) > ver(top)) top = $2; mode = "" }
    END {
      if (bad != "") print "FAIL " bad
      else if (found == 0) print "FAIL no minimum-OS load command found"
      else print "OK " top
    }'
}
