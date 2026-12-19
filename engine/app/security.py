"""Credential decryption and SSRF protection for outbound requests to customer targets."""
import base64
import ipaddress
import socket
from urllib.parse import urlparse

from cryptography.hazmat.primitives.ciphers.aead import AESGCM

from . import config

_KEY = base64.b64decode(config.ENCRYPTION_KEY)

BLOCKED_HOSTNAMES = {"localhost", "metadata.google.internal", "metadata", "instance-data", "kubernetes.default"}
BLOCKED_SUFFIXES = (".localhost", ".local", ".internal", ".lan", ".home.arpa", ".svc", ".cluster.local")
BLOCKED_PORTS = {22, 23, 25, 110, 143, 3306, 5432, 6379, 9200, 11211, 27017, 2375, 2379, 10250}
METADATA_IPS = {"169.254.169.254", "169.254.170.2", "100.100.100.200", "fd00:ec2::254"}


class SSRFError(Exception):
    pass


def decrypt_secret(blob: str | None) -> str | None:
    """Decrypt the backend's AES-256-GCM format: v1.<iv>.<tag>.<ciphertext> (base64 parts)."""
    if not blob:
        return None
    v, iv, tag, ct = blob.split(".")
    if v != "v1":
        raise ValueError("Unknown secret format")
    return AESGCM(_KEY).decrypt(base64.b64decode(iv), base64.b64decode(ct) + base64.b64decode(tag), None).decode()


def is_blocked_ip(ip: str) -> bool:
    try:
        addr = ipaddress.ip_address(ip)
    except ValueError:
        return True
    if isinstance(addr, ipaddress.IPv6Address) and addr.ipv4_mapped:
        addr = addr.ipv4_mapped
    if str(addr) in METADATA_IPS:
        return True
    if isinstance(addr, ipaddress.IPv4Address) and addr in ipaddress.ip_network("100.64.0.0/10"):
        return True
    return not addr.is_global or addr.is_multicast or addr.is_reserved or addr.is_loopback or addr.is_link_local or addr.is_private


def assert_safe_url(url: str) -> None:
    """Re-validated before every request so a DNS change after project creation cannot redirect scans inward."""
    p = urlparse(url)
    host = (p.hostname or "").lower()
    if not host:
        raise SSRFError("Invalid URL")
    if p.username or p.password:
        raise SSRFError("Credentials in URL are not allowed")
    if host in config.SSRF_ALLOW_HOSTS:
        return
    if p.scheme != "https":
        raise SSRFError("Only https:// targets are allowed")
    if host in BLOCKED_HOSTNAMES or host.endswith(BLOCKED_SUFFIXES):
        raise SSRFError("Internal hostnames cannot be scanned")
    port = p.port or 443
    if port in BLOCKED_PORTS:
        raise SSRFError(f"Port {port} is not allowed")
    try:
        infos = socket.getaddrinfo(host, port, proto=socket.IPPROTO_TCP)
    except socket.gaierror as e:
        raise SSRFError(f"Could not resolve {host}") from e
    addrs = {i[4][0] for i in infos}
    if not addrs or any(is_blocked_ip(a) for a in addrs):
        raise SSRFError("Target resolves to a private, loopback or metadata address")
