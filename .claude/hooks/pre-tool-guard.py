#!/usr/bin/env python3
"""Stops, before it runs, a command of Bash or PowerShell that loses work, goes around the hooks of git, or removes books and packages.

It gets the call as JSON in the standard input: 0 lets it go, and 2 stops it, with the reason in the standard error. It reads the command as a shell
would, so that the message of a commit, or a text that is only printed, may say anything. It is a net for slips, and not a wall: it cannot know what
is in a variable, or what a script does.
"""

import json
import re
import sys

REMOVE = {"rm", "remove-item", "ri", "del", "erase", "rd", "rmdir", "unlink", "shred"}
SHELLS = {"bash", "sh", "zsh", "dash", "pwsh", "powershell", "cmd"}
# What comes before the command that really runs, with the options of each that take a value.
WRAPPERS = {"sudo": "ugCDhpRT", "env": "uCS", "command": "", "xargs": "IndPLsaE", "nohup": "", "time": "", "exec": "a", "nice": "n", "timeout": "ks", "builtin": ""}
KEYWORDS = {"if", "then", "else", "elif", "do", "while", "until", "!", "{", "}"}
BOOKS = re.compile(r"(^|[/,:={])livros(?=$|[/,*?}])|\.(pdf|epub|stacks)(?=$|[*?,}])|\{[^}]*\b(pdf|epub|stacks)\b[^}]*\}")
HEREDOC = re.compile(r"(?<!<)<<(-?)[ \t]*(?:'([^'\n]+)'|\"([^\"\n]+)\"|\\?([A-Za-z_]\w*))")


def last_line(m, text, start):
    """The line that ends the heredoc `m`, or None."""
    return re.compile(r"^\t*" + re.escape(m[2] or m[3] or m[4]) + r"\r?$", re.M).search(text, start)


def closing(text, at):
    """Where the parenthesis that opened before `at` closes."""
    depth, quote = 1, ""
    while at < len(text):
        c = text[at]
        if quote:
            if c == "\\" and quote == '"':
                at += 1
            elif c == quote:
                quote = ""
        elif text.startswith("<<", at) and (m := HEREDOC.match(text, at)):  # its body may have quotes that never close
            end = last_line(m, text, m.end())
            at =end.end() if end else len(text)
            continue
        elif c in "'\"":
            quote = c
        elif c == "\\":
            at += 1
        elif c in "()":
            depth += 1 if c == "(" else -1
            if not depth:
                return at
        at += 1
    return len(text)


def commands(text, power):
    """The simple commands of a text, each with the number of its pipeline, and the texts inside it that also run."""
    inner = []
    if power:
        text = re.sub(r"@(['\"])[ \t]*\r?\n.*?\r?\n\1@", "''", text, flags=re.S)
    found, words, word, line, at, n = [], [], None, 0, 0, len(text)
    escape = "`" if power else "\\"

    def end_word():
        nonlocal word
        if word is not None:
            words.append(word)
            word = None

    def end_command(new_line):
        nonlocal words, line
        end_word()
        if words:
            found.append((line, words))
            words = []
        line += new_line

    while at < n:
        c = text[at]
        if c == escape and at + 1 < n:
            if text[at + 1] == "\n":
                at += 2
            elif text.startswith("\r\n", at + 1):
                at += 3
            else:
                word = (word or "") + text[at + 1]
                at += 2
        elif not power and text.startswith("<<", at) and (m := HEREDOC.match(text, at)):
            start = text.find("\n", m.end())
            if start < 0:
                at = m.end()
                continue
            end = last_line(m, text, start + 1)
            end_word()
            if any(name_of(w) in SHELLS for w in unwrapped(words)[:1]):
                inner.append(text[start + 1 : end.start() if end else n])
            # The body is only a text, but the rest of the line that opened it still runs.
            text = text[:at] + text[m.end() : start] + (text[end.end() :] if end else "")
            n = len(text)
        elif c == "'":
            end = text.find("'", at + 1)
            end = n if end < 0 else end
            word = (word or "") + text[at + 1 : end]
            at = end + 1
        elif c == '"':
            word, at = word or "", at + 1
            while at < n and text[at] != '"':
                if text[at] == escape and at + 1 < n:
                    word += text[at + 1]
                    at += 2
                elif text.startswith("$(", at):
                    end = closing(text, at + 2)
                    inner.append(text[at + 2 : end])
                    word += "$()"
                    at = end + 1
                elif text[at] == "`":
                    end = text.find("`", at + 1)
                    end = n if end < 0 else end
                    inner.append(text[at + 1 : end])
                    at = end + 1
                else:
                    word += text[at]
                    at += 1
            at += 1
        elif text.startswith("$(", at) or c == "`":
            end = closing(text, at + 2) if c == "$" else text.find("`", at + 1)
            end = n if end < 0 else end
            inner.append(text[at + (2 if c == "$" else 1) : end])
            word = (word or "") + "$()"
            at = end + 1
        elif c == "#" and word is None:
            end = text.find("\n", at)
            at = n if end < 0 else end
        elif c in " \t\r":
            end_word()
            at += 1
        elif c == "|":
            twice = text.startswith("||", at)
            end_command(twice)
            at += 2 if twice else 1
        elif c == "&" and (text[at - 1 : at] in ("<", ">") or text[at + 1 : at + 2] == ">"):  # 2>&1, &>
            word = (word or "") + c
            at += 1
        elif c in ";&\n":
            end_command(True)
            at += 1
        elif c in "()" or (power and c in "{}"):
            end_command(False)
            at += 1
        else:
            word = (word or "") + c
            at += 1
    end_command(True)
    return found, inner


def name_of(word):
    return re.sub(r"\.exe$", "", word.replace("\\", "/").rsplit("/", 1)[-1].lower())


def unwrapped(words):
    """The words from the command that really runs on."""
    while words:
        name = name_of(words[0])
        if name in KEYWORDS or re.match(r"[A-Za-z_]\w*\+?=", words[0]):
            words = words[1:]
        elif name in WRAPPERS:
            takes, words = WRAPPERS[name], words[1:]
            while words and words[0].startswith("-"):
                two = len(words[0]) == 2 and words[0][1] in takes
                words = words[2 if two else 1 :]
            if name == "timeout":
                words = words[1:]
        else:
            break
    return words


def short(arg, flag, takes=""):
    """Whether a group of short options, as `-am`, has this one, and not as part of the value of another."""
    if not re.match(r"-[A-Za-z0-9]", arg):
        return False
    for c in arg[1:]:
        if c == flag:
            return True
        if c in takes:
            return False
    return False


def long(arg, name, least):
    """Whether it is this long option, which git also takes when cut short."""
    arg = arg.split("=", 1)[0]
    return len(arg) >= least and name.startswith(arg)


VALUES = {  # the options that take the next word, which is then only a text
    "commit": ("mFCct", {"--message", "--file", "--author", "--date", "--reuse-message", "--reedit-message", "--fixup", "--squash", "--trailer", "--template", "--cleanup", "--pathspec-from-file"}),
    "merge": ("mFsX", {"--message", "--file", "--strategy", "--strategy-option"}),
    "tag": ("mFu", {"--message", "--file"}),
    "stash": ("m", {"--message"}),
    "notes": ("mFCc", {"--message", "--file"}),
    "push": ("o", {"--push-option", "--repo", "--receive-pack", "--exec"}),
}
BEFORE = {"-C", "-c", "--git-dir", "--work-tree", "--namespace", "--config-env", "--super-prefix"}  # the same, before the name of the command


def git(words):
    """Why a command of git is stopped, or None."""
    args, hooks_off = words[1:], False
    while args and args[0].startswith("-"):
        if args[0] in ("-c", "--config-env") and len(args) > 1:
            hooks_off |= args[1].lower().startswith("core.hookspath")
        args = args[2 if args[0] in BEFORE else 1 :]
    if not args:
        return None
    sub, rest = args[0].lower(), args[1:]
    takes, names = VALUES.get(sub, ("", set()))
    options, places, only_paths = [], [], False
    while rest:
        a = rest.pop(0)
        if only_paths:
            places.append(a)
        elif a == "--":
            only_paths = True
        elif a.startswith("-") and len(a) > 1:
            options.append(a)
            value = 0 if a.startswith("--") else next((i for i, c in enumerate(a[1:], 1) if c in takes), 0)
            if rest and (a in names or (value and value == len(a) - 1)):
                rest.pop(0)
        else:
            places.append(a)
    if any(long(a, "--no-verify", 9) for a in options) or (hooks_off and sub in ("commit", "push", "merge", "am", "rebase")):
        return "it goes around the hooks of git"
    if sub == "push" and (any(short(a, "f", "o") or a.startswith("--force-with-lease") or long(a, "--force", 5) for a in options) or any(p.startswith("+") for p in places)):
        return "a push by force rewrites what is published"
    if sub == "commit" and any(short(a, "n", "mFCctSu") for a in options):
        return "git commit -n goes around the hooks of git"
    if sub == "reset" and any(long(a, "--hard", 4) for a in options):
        return "a hard reset loses what was not committed"
    if sub == "clean":
        return "git clean deletes files that git does not have"
    if sub == "checkout" and (only_paths or any(p in (".", "./", ":/") for p in places)):
        return "git checkout of files loses what was not committed"
    if sub == "restore":
        return "git restore loses what was not committed"
    if sub == "stash" and places[:1] in (["drop"], ["clear"]):
        return f"git stash {places[0]} deletes what was put aside"
    if sub == "branch":
        delete = any(short(a, "d", "u") or long(a, "--delete", 5) for a in options)
        force = any(short(a, "f", "u") or long(a, "--force", 5) for a in options)
        if any(short(a, "D", "u") for a in options) or (delete and force):
            return "git branch -D deletes commits that may be nowhere else"
    if sub == "rm" and any(is_book(p) for p in places):
        return "it removes books or packages"
    return None


def is_book(word):
    return bool(BOOKS.search(word.replace("\\", "/").lower().rstrip()))


def reason(text, power, inside=False, depth=0):
    """Why a text of a shell is stopped, or None. `inside` is when it runs in the folder of the books."""
    if depth > 5:
        return "there are too many nested commands to check"
    found, inner = commands(text, power)
    piped = {}
    for line, words in found:
        piped.setdefault(line, []).extend(words)
    for line, words in found:
        words = unwrapped(words)
        if not words:
            continue
        name, args = name_of(words[0]), words[1:]
        if name == "git":
            if why := git(words):
                return why
        elif name in ("cd", "chdir", "pushd", "set-location", "sl", "push-location"):
            inside = any(is_book(a) for a in args)
        elif name in ("eval", "iex", "invoke-expression"):
            inner.append(" ".join(args))
        elif name in SHELLS:
            windows = name in ("pwsh", "powershell", "cmd")
            for i, a in enumerate(args):
                if a.lower() in ("/c", "/k") if name == "cmd" else re.fullmatch(r"-c(o(m(m(a(nd?)?)?)?)?)?" if windows else r"-[a-z]*c", a, re.I if windows else 0):
                    if why := reason(" ".join(args[i + 1 :]) if windows else "".join(args[i + 1 : i + 2]), windows, inside, depth + 1):
                        return why
                    break
        removes = name in REMOVE or (name == "find" and ("-delete" in args or any(name_of(a) in REMOVE for a in args)))
        if removes and (inside or any(is_book(w) for w in piped[line])):
            return "it removes books or packages (livros, *.pdf, *.epub, *.stacks)"
    for other in inner:
        if why := reason(other, power, inside, depth + 1):
            return why
    return None


def main():
    call = json.loads(sys.stdin.buffer.read().decode("utf-8-sig"))
    tool = call.get("tool_name")
    command = (call.get("tool_input") or {}).get("command")
    if tool not in ("Bash", "PowerShell") or not isinstance(command, str):
        return 0
    if why := reason(command, tool == "PowerShell", is_book(str(call.get("cwd") or ""))):
        print(f"Blocked by .claude/hooks/pre-tool-guard.py: {why}. Do not look for another way to do it: tell the user, who can run it.", file=sys.stderr)
        return 2
    return 0


if __name__ == "__main__":
    try:
        code = main()
    except Exception as error:  # what could not be checked does not run
        print(f"Blocked by .claude/hooks/pre-tool-guard.py: it could not check the command ({type(error).__name__}: {error}).", file=sys.stderr)
        code = 2
    sys.exit(code)
