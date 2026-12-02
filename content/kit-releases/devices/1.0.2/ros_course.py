"""Constants and guards shared by the two local Noetic teaching nodes."""
from urllib.parse import urlsplit


TOPIC = "/minipi_lab/cmd_vel"
MASTER_URI = "http://127.0.0.1:11371"
LISTENER = "minipi_course_listener"
MESSAGE_TYPE = "geometry_msgs/Twist"


def require_course_environment(env):
    if env.get("ROS_VERSION") != "1" or env.get("ROS_DISTRO") != "noetic":
        raise ValueError("Use the classroom ROS 1 Noetic environment")
    if (env.get("ROS_MASTER_URI") != MASTER_URI or env.get("ROS_HOSTNAME") != "127.0.0.1"
            or env.get("ROS_IP") or env.get("ROS_IPV6") or env.get("ROS_NAMESPACE") not in (None, "", "/")):
        raise ValueError("Use a clean local-only lab terminal and source course_env.sh")


def require_course_subscriber(master):
    publishers, subscribers, _services = master.getSystemState()
    if dict(publishers).get(TOPIC):
        raise ValueError("The teaching topic already has a publisher. Close the earlier publisher first")
    if dict(subscribers).get(TOPIC) != ["/" + LISTENER]:
        raise ValueError("Start the course listener and remove any other subscribers on the teaching topic")
    listener_address = urlsplit(master.lookupNode("/" + LISTENER))
    if listener_address.scheme != "http" or listener_address.hostname != "127.0.0.1":
        raise ValueError("The teaching subscriber must use the loopback address")
    if dict(master.getTopicTypes()).get(TOPIC) != MESSAGE_TYPE:
        raise ValueError("The teaching topic must use geometry_msgs/Twist")
