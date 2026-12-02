"""在 ROS 1 Noetic 中补齐发布节点，再提交这个 Python 文件。"""
import rospy
from geometry_msgs.msg import Twist


def main():
    rospy.init_node("student_twist_publisher", anonymous=True)
    # TODO: 使用题目指定的话题创建 Publisher，设置 queue_size。
    message = Twist()
    # TODO: 为 linear.x/y/z 和 angular.x/y/z 分别赋值。
    # TODO: 按 30 Hz 循环发布，收到关闭请求时退出。


if __name__ == "__main__":
    main()
