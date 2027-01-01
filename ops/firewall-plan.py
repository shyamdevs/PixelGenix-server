"""Print a UFW plan for a fresh, dedicated Tunnel VPS. Never execute firewall changes."""
import ipaddress
import sys
if len(sys.argv)!=3:
    raise SystemExit("Usage: python3 firewall-plan.py ADMIN_IP SSH_PORT")
ip=ipaddress.ip_address(sys.argv[1])
port=int(sys.argv[2])
if not ip.is_global or ip.is_multicast or "%" in str(ip) or not 1<=port<=65535:
    raise SystemExit("Supply the public source IP and actual SSH port")
print("# Review existing rules, cloud firewall, IPv6 and Docker before any changes.")
print("sudo ufw status numbered")
print(f"sudo ufw allow from {ip} to any port {port} proto tcp")
print("sudo ufw default deny incoming")
print("sudo ufw default allow outgoing")
print("# Confirm console access and SSH allow rules before enabling.")
print("sudo ufw enable")
print("sudo ufw status verbose")
