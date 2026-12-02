# Source from the extracted course directory in a clean Bash terminal.
if [ "${ROS_VERSION:-}" = '2' ]; then
  printf '%s\n' 'Start a clean Bash terminal without ROS 2 for this Noetic exercise.' >&2
  return 1
fi
if [ ! -f './course_env.sh' ] || [ ! -f './first_twist.py' ]; then
  printf '%s\n' 'Change to the directory containing first_twist.py and source course_env.sh again.' >&2
  return 1
fi
if [ ! -r /opt/ros/noetic/setup.bash ]; then
  printf '%s\n' 'Noetic setup is unavailable. Use the classroom Noetic image or the offline exercise.' >&2
  return 1
fi
. /opt/ros/noetic/setup.bash || return 1
unset ROS_IP ROS_NAMESPACE ROS_IPV6
export ROS_HOSTNAME=127.0.0.1
export ROS_MASTER_URI=http://127.0.0.1:11371
export ROS_HOME="$PWD/ros-course-state"
export ROS_LOG_DIR="$ROS_HOME/log"
mkdir -p -- "$ROS_LOG_DIR" || return 1
