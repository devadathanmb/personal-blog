---
author: Devadathan M B
pubDate: 2023-07-29T15:20:35Z
lastModDate: 2026-12-22T12:00:00Z
title: Autologin in Linux using Getty
featured: false
draft: false
tags:
  - linux
  - systemd
  - tutorial
description: How to enable autologin in Linux using Getty.
---

This post will explain how you can enable/disable autologin in Linux distros using the Getty systemd
service.

## Why?

Well sometimes, you're too lazy even to type the password right? Or you're running a minimalistic
system without a login manager and you don't want to get stuck in the tty typing username and
password everytime to login. This is where the getty service is gonna help you out.

## What is Getty?

In traditional Unix-like systems, a "getty" is a program that manages the login process on virtual
terminals (VTs) or consoles.

The name "getty" stands for "get tty" (get teletype) and originates from the time when teletypes
were commonly used as input/output devices.

Getty is responsible for prompting users for their username and password when they access a
terminal, and it spawns a login shell after successful authentication.

In modern Linux distributions that use systemd, the getty service is often managed by systemd, which
is a system and service manager for Linux operating systems. systemd takes care of starting and
managing getty instances, as well as other system services. The getty service is responsible for
displaying the login prompt and managing user logins on virtual terminals.

## No password means easy hecking?

Well, fair question. But if you're already using a non-encrypted drive there's pretty much no base
for that argument.

**Physical access = God access**

_Don't forget to encrypt your drive the next time you install Linux_

## How to do this?

Enough talking. Let's get straight into business.

### Steps

1. Create an override for the getty service on `tty1`.

```bash
sudo systemctl edit getty@tty1.service
```

This opens an editor. Whatever you write here goes into a separate override file, so the original
service stays untouched and system updates won't wipe your change.

2. Add these lines in the space the comments point you to

```ini
[Service]
ExecStart=
ExecStart=-/sbin/agetty -i -a <username> %I $TERM
```

Where `<username>` will be your username. For example, if your username is `ram`:

```ini
[Service]
ExecStart=
ExecStart=-/sbin/agetty -i -a ram %I $TERM
```

The empty `ExecStart=` is not a typo. It clears the original command before setting the new one.

```
agetty : Program that manages the virtual terminal

-i : Don't print the contents of /etc/issue before the login prompt

-a : Log in this user automatically

%I : The terminal name, filled in by systemd (tty1 here)

$TERM : The terminal type
```

3. Save the file and reboot. And thou shall enter no password from now on.

Changed your mind? Remove the override and reboot.

```bash
sudo systemctl revert getty@tty1.service
```

Goodbye
