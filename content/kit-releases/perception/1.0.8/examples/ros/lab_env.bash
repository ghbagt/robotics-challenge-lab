# 用 Bash 的 source 加载。LAB 指向自己的可写课程目录。
if [[ -z ${LAB:-} || ! -d "$LAB" || ! -w "$LAB" ]]; then
    printf '%s\n' '请把 LAB 设为自己的可写课程目录。' >&2
    return 1
fi
if [[ ${ROS_VERSION:-} == 2 ]]; then
    printf '%s\n' '请在新的 Bash 会话中加载 Noetic。' >&2
    return 1
fi
minipi_port=${MINIPI_LAB_PORT:-11371}
if [[ ! $minipi_port =~ ^[1-9][0-9]{0,4}$ ]] || (( minipi_port > 65535 )); then
    printf '%s\n' 'MINIPI_LAB_PORT 应为 1 至 65535 的端口。' >&2
    return 1
fi
export ROS_HOME="$LAB/ros-home"
export ROS_LOG_DIR="$ROS_HOME/log"
export PYTHONDONTWRITEBYTECODE=1
mkdir -p -- "$ROS_LOG_DIR" && source /opt/ros/noetic/setup.bash || return 1
unset ROS_IP ROS_NAMESPACE
export ROS_HOSTNAME=127.0.0.1
export ROS_MASTER_URI="http://127.0.0.1:$minipi_port"
unset minipi_port
