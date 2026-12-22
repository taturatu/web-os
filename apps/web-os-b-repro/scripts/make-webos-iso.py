# Build the Web OS Alpine guest ISO and its split parts.
#
# Input : the stock alpine-virt x86 ISO (alpine-3.21.10.iso) and
#         webos.apkovl.tar.gz (kept next to this script).
# Output: alpine-webos-v3-<start>-<end>.iso parts + alpine-webos-v3.json in
#         public/images/.
#
# What the apkovl (an Alpine overlay found automatically by
# nlplug-findfs at boot) contains, and why:
#   etc/.default_boot_services  - empty marker; WITHOUT it the initramfs
#       assumes the overlay carries the full runlevel config and adds NO
#       default services (no modloop -> no /lib/modules -> no drivers).
#   etc/inittab                 - autologin root shells on tty0/ttyS0
#       (replaces the getty lines; tty1 gets a placeholder entry so the
#       initramfs does not append a competing getty).
#   etc/apk/repositories        - CD repo + https main/community.
#   etc/modules                 - ne2k-pci (the v86 RTL8029 NIC), loaded
#       by the stock "modules" boot service.
#   etc/init.d/webos-net + etc/runlevels/boot/webos-net
#       - the live-CD runlevels have no networking service; this brings
#       up lo + eth0 with a foreground one-shot udhcpc (the v86 relay
#       runs a DHCP server at 192.168.86.1 and forwards DNS/TCP).
#   etc/motd, etc/profile.d/webos.sh - user hints.
#
# syslinux.cfg is also replaced: stock APPEND + "noautodetect" so the
# hwdrivers service skips its full modalias scan (two batched modprobe
# runs over every /sys alias; under v86 emulation that stalls the boot
# for many minutes - the drivers we need are loaded explicitly instead).
# The boot header is rewritten too: stock is "TIMEOUT 10 / PROMPT 1",
# i.e. ISOLINUX shows a "boot:" prompt. The countdown is cancelled by
# any pending keyboard/serial input, and on a phone there is no
# keyboard to press Enter with - the user's Android Chrome sat at the
# prompt forever (2026-11-25). "PROMPT 0" + a sub-second TIMEOUT +
# ONTIMEOUT makes the boot fully non-interactive.
#
# The ISO is ~50 MB, over the hosting's 25 MB per-file limit, so it is
# served split; v86 reassembles it on demand (cdrom use_parts). Part
# names follow libv86's rule: <base><start>-<start+chunk><ext>.
import json
import os
import pycdlib

HERE = os.path.dirname(os.path.abspath(__file__))
APP = os.path.dirname(HERE)
CHUNK = 8388608


def main(stock_iso: str) -> None:
    ovl = os.path.join(HERE, "webos.apkovl.tar.gz")
    iso = pycdlib.PyCdlib()
    iso.open(stock_iso)
    with open("/tmp/syslinux-stock.cfg", "wb") as f:
        iso.get_file_from_iso_fp(f, joliet_path="/boot/syslinux/syslinux.cfg")
    stock_cfg = open("/tmp/syslinux-stock.cfg").read()
    prod_cfg = stock_cfg.replace(
        "APPEND modules=loop,squashfs,sd-mod,usb-storage quiet ",
        "APPEND modules=loop,squashfs,sd-mod,usb-storage quiet noautodetect",
    )
    assert prod_cfg != stock_cfg, "APPEND line not found in syslinux.cfg"
    prod_cfg2 = prod_cfg.replace(
        "TIMEOUT 10\nPROMPT 1\nDEFAULT virt\n",
        "TIMEOUT 5\nPROMPT 0\nDEFAULT virt\nONTIMEOUT virt\n",
    )
    assert prod_cfg2 != prod_cfg, "TIMEOUT/PROMPT header not found in syslinux.cfg"
    prod_cfg = prod_cfg2
    with open("/tmp/syslinux-prod.cfg", "w") as f:
        f.write(prod_cfg)

    iso.add_file(
        ovl,
        iso_path="/WEBOS_APKOVL_TAR.GZ;1",
        joliet_path="/webos.apkovl.tar.gz",
        rr_name="webos.apkovl.tar.gz",
    )
    iso.rm_file(
        iso_path="/BOOT/SYSLINUX/SYSLINUX.CFG;1",
        joliet_path="/boot/syslinux/syslinux.cfg",
    )
    iso.add_file(
        "/tmp/syslinux-prod.cfg",
        iso_path="/BOOT/SYSLINUX/SYSLINUX.CFG;1",
        joliet_path="/boot/syslinux/syslinux.cfg",
        rr_name="syslinux.cfg",
    )
    out_iso = "/tmp/alpine-webos.iso"
    iso.write(out_iso)
    iso.close()

    data = open(out_iso, "rb").read()
    images = os.path.join(APP, "public", "images")
    os.makedirs(images, exist_ok=True)
    for start in range(0, len(data), CHUNK):
        # v86's AsyncXHRPartfileBuffer appends "-" to the basename before
        # appending "<start>-<end>", so the on-disk part names must carry
        # that hyphen: alpine-webos-v3-<start>-<end>.iso. Without it every
        # part request misses and the hosting SPA fallback (index.html)
        # is served to the emulator instead of ISO data. The "v3" segment
        # also sidesteps the day-long HTTP cache of the v2 parts (whose
        # syslinux.cfg waited at the ISOLINUX boot: prompt).
        name = f"alpine-webos-v3-{start}-{start + CHUNK}.iso"
        with open(os.path.join(images, name), "wb") as f:
            f.write(data[start : start + CHUNK])
    manifest = {"url": "/images/alpine-webos-v3.iso", "size": len(data), "chunkSize": CHUNK}
    with open(os.path.join(images, "alpine-webos-v3.json"), "w") as f:
        json.dump(manifest, f, indent=2)
    print("parts + manifest written:", manifest)


if __name__ == "__main__":
    import sys

    main(sys.argv[1] if len(sys.argv) > 1 else "alpine-3.21.10.iso")
