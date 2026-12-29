"""Wait for a local service in CI without assuming a fixed startup duration."""

import sys
import time
from urllib.error import URLError
from urllib.request import urlopen

for attempt in range(60):
    try:
        with urlopen(sys.argv[1], timeout=2) as response:
            if response.status == 200:
                print("Service is ready")
                break
    except URLError:
        time.sleep(0.5)
else:
    raise SystemExit("Service did not become ready")
