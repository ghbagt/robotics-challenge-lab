import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { assessmentVersion, assessmentRuleInputs, grade } from '../server/grade.mjs';
import { ros1Rule, runRos1Practice } from '../server/ros1-grade.mjs';

const lesson = JSON.parse(readFileSync(new URL('../content/catalog.json', import.meta.url), 'utf8'))
  .lessons.find(item => item.id === 'ros');

test('ROS 1 classroom contract and recorded assessment rules agree', () => {
  assert.equal(assessmentVersion(lesson), 'ros1-twist-30hz-v1');
  assert.deepEqual(assessmentRuleInputs(lesson), { ros1: ros1Rule });
  assert.ok(lesson.prompt.includes(ros1Rule.topic));
  assert.ok(lesson.prompt.includes(ros1Rule.messageType));
  assert.equal(ros1Rule.fields.length, 6);
  assert.equal(ros1Rule.targetHz, 30);
});

test('Noetic observes real topic, type, all components and arrival rate', {
  // Eight sequential observations can each use 23 seconds and two six-second container cleanups.
  skip: !process.env.ROS1_GRADER_ENGINE, timeout: 280_000
}, async () => {
  const program = ({ topic = ros1Rule.topic, rate = 30, angularY = -0.08, wrongType = false } = {}) => [
    'import rospy',
    'from ' + (wrongType ? 'std_msgs.msg import String' : 'geometry_msgs.msg import Twist'),
    'rospy.init_node("student_publisher", anonymous=True)',
    'pub = rospy.Publisher(' + JSON.stringify(topic) + ', ' + (wrongType ? 'String' : 'Twist') + ', queue_size=10)',
    ...(wrongType ? ['msg = String("test")'] : [
      'msg = Twist()',
      'msg.linear.x, msg.linear.y, msg.linear.z = 0.05, -0.02, 0.03',
      'msg.angular.x, msg.angular.y, msg.angular.z = 0.10, ' + angularY + ', 0.12'
    ]),
    'clock = rospy.Rate(' + rate + ')',
    'while not rospy.is_shutdown():', '    pub.publish(msg)', '    clock.sleep()'
  ].join('\n');

  const correct = await grade(lesson, program());
  assert.equal(correct.passed, true, JSON.stringify(correct));
  assert.equal(correct.checks.length, 9);
  assert.match(correct.checks.at(-1).feedback, /实测 .* Hz/);
  assert.equal(correct.execution.backend, 'ros1-container');

  const practice = await runRos1Practice(program({ topic: '/minipi_lab/practice_twist', rate: 10 })
    .replace('0.05, -0.02, 0.03', '0.04, 0, 0')
    .replace('0.10, -0.08, 0.12', '0, 0, -0.2'));
  assert.equal(practice.passed, true, JSON.stringify(practice));
  assert.equal(practice.checks[0].title, '/minipi_lab/practice_twist');
  assert.match(practice.checks.at(-1).title, /10 Hz/);

  const wrongField = await grade(lesson, program({ angularY: 0.08 }));
  assert.equal(wrongField.passed, false);
  assert.deepEqual(wrongField.checks.filter(check => !check.passed).map(check => check.id), ['angular-y']);

  const slow = await grade(lesson, program({ rate: 10 }));
  assert.equal(slow.passed, false);
  assert.deepEqual(slow.checks.filter(check => !check.passed).map(check => check.id), ['frequency']);

  const wrongType = await grade(lesson, program({ wrongType: true }));
  assert.equal(wrongType.passed, false);
  assert.equal(wrongType.checks[0].passed, true);
  assert.equal(wrongType.checks[1].passed, false);
  assert.match(wrongType.checks[1].feedback, /std_msgs\/String/);

  const wrongTopic = await grade(lesson, program({ topic: '/minipi_lab/assessment_other' }));
  assert.equal(wrongTopic.passed, false);
  assert.equal(wrongTopic.checks[0].passed, false);

  const burst = await grade(lesson, program().replace(
    'clock = rospy.Rate(30)\nwhile not rospy.is_shutdown():\n    pub.publish(msg)\n    clock.sleep()',
    'rospy.sleep(0.5)\nfor _ in range(90):\n    pub.publish(msg)\n    rospy.sleep(0.005)\nrospy.spin()'
  ));
  assert.equal(burst.passed, false);
  assert.ok(burst.checks.find(check => check.id === 'frequency' && !check.passed));

  const printed = await grade(lesson, 'print("Twist, 30 Hz")');
  assert.equal(printed.passed, false);
  assert.ok(printed.checks.every(check => !check.passed));
});

